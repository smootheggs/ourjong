package app.ourjong

import android.annotation.SuppressLint
import android.content.ActivityNotFoundException
import android.content.Context
import android.content.Intent
import android.content.MutableContextWrapper
import android.content.res.Configuration
import android.graphics.Color
import android.net.Uri
import android.net.nsd.NsdManager
import android.net.nsd.NsdServiceInfo
import android.os.Handler
import android.os.Looper
import android.view.ViewGroup
import android.webkit.JavascriptInterface
import android.webkit.RenderProcessGoneDetail
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout
import androidx.activity.ComponentActivity
import androidx.webkit.WebViewAssetLoader
import org.json.JSONArray
import org.json.JSONObject

/**
 * The window that shows the table: MainActivity full screen, or BubbleActivity in a bubble.
 */
interface TableHost {
    /** The activity itself (the page's dialogs and keyboard belong to it). */
    val activity: ComponentActivity
    /** Where the page goes. */
    val frame: FrameLayout
    /** The space taken by the cut-out and bars, in CSS pixels: top, right, bottom, left. */
    val safeArea: FloatArray
    /** Paint the window behind the page for a theme ("felt", "oled", "white"). UI thread. */
    fun showRoom(theme: String)
}

/**
 * The one game page of the app, kept for as long as the app runs (not per window): the full-screen
 * activity and the bubble show the same page, so a game in progress is the same game in both, and
 * a window closing never ends it. Its bridges to the page live here too: the theme, hosting a table
 * on the Wi-Fi (LanServer), joining another tablet's table (LanClient), finding tables (DNS-SD),
 * and the bubble.
 *
 * Pages are served from the APK's assets at https://appassets.androidplatform.net/, a name only
 * this WebView answers; any other page or file request gets an empty answer, and links that would
 * leave the game are ignored. UI thread only, except where a bridge says otherwise.
 */
@SuppressLint("StaticFieldLeak") // holds the application context only, between windows
object Table {
    const val HOST = WebViewAssetLoader.DEFAULT_DOMAIN
    private const val PREFS = "slothlynx"
    private const val KEY_ROOM = "room"
    /** How SlothLynx tables announce themselves on the Wi-Fi. */
    private const val SERVICE_TYPE = "_slothlynx._tcp"
    /** Most tables listed (and waiting to be resolved) from the Wi-Fi. */
    private const val MAX_FOUND = 32

    private val main = Handler(Looper.getMainLooper())
    private lateinit var app: Context
    private var web: WebView? = null
    private var wrapper: MutableContextWrapper? = null
    /** The window showing the page now. */
    /** Read from the page's bridge threads too. */
    @Volatile private var host: TableHost? = null

    /** The theme the page last asked for, kept for the next start. */
    var room = "felt"
        private set

    fun init(context: Context) {
        if (::app.isInitialized) return
        app = context.applicationContext
        room = app.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString(KEY_ROOM, "felt") ?: "felt"
    }

    /** Puts the page in `host`'s window (taking it from the other window, if it is there). */
    fun attach(host: TableHost) {
        init(host.activity)
        this.host = host
        val page = web ?: create(host.activity)
        wrapper?.baseContext = host.activity
        val parent = page.parent as? ViewGroup
        if (parent !== host.frame) {
            parent?.removeView(page)
            host.frame.addView(page, FrameLayout.LayoutParams(FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT))
        }
        page.setBackgroundColor(roomColour(room))
        page.onResume()
        host.showRoom(room)
        pushSafeArea()
        pushBubble()
    }

    /** Tells the page whether it's in the bubble: it drops frosted glass and endless animations there, which flicker. */
    private fun pushBubble() {
        val bubble = host is BubbleActivity
        web?.evaluateJavascript("document.documentElement.toggleAttribute('data-bubble', $bubble)", null)
    }

    /** `host`'s window is going away: the page waits, unshown, for the next one. */
    fun detach(host: TableHost) {
        if (this.host !== host) return
        this.host = null
        val page = web ?: return
        (page.parent as? ViewGroup)?.removeView(page)
        wrapper?.baseContext = app
    }

    /** True while the page is in `host`'s window. */
    fun isIn(host: TableHost): Boolean = web?.parent === host.frame

    /** Back: the page's own history first; false when there is none (the caller decides). */
    fun goBack(): Boolean {
        val page = web ?: return false
        if (!page.canGoBack()) return false
        page.goBack()
        return true
    }

    /** Night mode switched (uiMode is in configChanges, so the page stays): tell the page. */
    fun nightChanged() {
        web?.evaluateJavascript("window.dispatchEvent(new Event('oj-uimode'))", null)
    }

    fun isNight(): Boolean = (app.resources.configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES

    /**
     * Hands the page the space taken by the camera cut-out (and any bars on screen) as the CSS
     * variables --oj-safe-top/right/bottom/left, which the page's --safe-* sizes read.
     */
    fun pushSafeArea() {
        val page = web ?: return
        val area = host?.safeArea ?: floatArrayOf(0f, 0f, 0f, 0f)
        val (top, right, bottom, left) = area.map { "%.1fpx".format(java.util.Locale.ROOT, it) }
        page.evaluateJavascript(
            "(function(s){s.setProperty('--oj-safe-top','$top');s.setProperty('--oj-safe-right','$right');" +
                "s.setProperty('--oj-safe-bottom','$bottom');s.setProperty('--oj-safe-left','$left');})(document.documentElement.style)",
            null,
        )
    }

    fun roomColour(theme: String): Int = when (theme) {
        "oled" -> Color.BLACK
        "white" -> Color.WHITE
        else -> Color.parseColor("#12382D") // the felt's splash green
    }

    @SuppressLint("SetJavaScriptEnabled", "JavascriptInterface")
    private fun create(activity: ComponentActivity): WebView {
        val context = MutableContextWrapper(activity)
        wrapper = context
        val loader = WebViewAssetLoader.Builder().addPathHandler("/", GameFiles(app.assets)).build()
        val page = WebView(context).apply {
            setBackgroundColor(roomColour(room))
            settings.apply {
                javaScriptEnabled = true
                domStorageEnabled = true          // names and difficulty are kept in localStorage
                mediaPlaybackRequiresUserGesture = false
                allowFileAccess = false
                allowContentAccess = false
                setSupportMultipleWindows(false)
                setGeolocationEnabled(false)
                // The game sizes its tiles, cards and text to the screen itself. Left to follow the
                // phone's font size, a large setting would blow up the text inside boxes measured
                // for it, which breaks layouts on both screens of a foldable.
                textZoom = 100
            }
            webViewClient = object : WebViewClient() {
                // The game's own files come from the APK. One outside address is let through: the
                // project's GitHub releases, asked once a day whether a newer version is out.
                // Only https on the APK's own host is the APK: the loader serves nothing else, and a
                // request it can't answer gets a 404 here instead of going out to the real network.
                override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): WebResourceResponse? = when {
                    request.url.host == HOST && request.url.scheme == "https" -> loader.shouldInterceptRequest(request.url) ?: notFound()
                    isReleaseCheck(request) -> null
                    else -> blocked()
                }

                // The page never leaves the APK. A download link (the newest SlothLynx on GitHub)
                // opens in the phone's browser, which downloads it; other links go nowhere.
                override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
                    if (request.url.host == HOST && request.url.scheme == "https") return false
                    if (isDownload(request.url)) openInBrowser(request.url)
                    return true
                }

                // A fresh page doesn't know the safe areas (or whether it's in the bubble) yet.
                override fun onPageFinished(view: WebView, url: String) {
                    pushSafeArea()
                    pushBubble()
                }

                // Android may end the page's renderer in the background to free memory. Instead
                // of closing the app, start a new page: a table in progress comes back from what
                // the page saved (see apps/client/src/network/resume.ts).
                override fun onRenderProcessGone(view: WebView, detail: RenderProcessGoneDetail): Boolean {
                    if (view === web) {
                        // The old page's connections to other tables go with it (the new page makes its own).
                        if (linksMade.isInitialized()) links.closeAll()
                        (view.parent as? ViewGroup)?.removeView(view)
                        view.destroy()
                        web = null
                        host?.let { attach(it) }
                    }
                    return true
                }
            }
            // The page's only ways to talk to the app. Only the game's own pages from the APK are
            // ever loaded here (see shouldInterceptRequest).
            addJavascriptInterface(RoomBridge(), "SlothLynxRoom")
            addJavascriptInterface(LanBridge(), "SlothLynxLan")
            addJavascriptInterface(LinkBridge(), "SlothLynxLink")
            addJavascriptInterface(BubbleBridge(), "SlothLynxBubble")
            loadUrl("https://$HOST/index.html")
        }
        web = page
        return page
    }

    /** Anything outside the game gets an empty answer instead of a network request. */
    private const val REPO = "/repos/smootheggs/ourjong/releases/latest"

    private fun isReleaseCheck(request: WebResourceRequest) =
        request.method == "GET" && request.url.scheme == "https" && request.url.host == "api.github.com" && request.url.path == REPO

    private fun isDownload(url: Uri) =
        url.scheme == "https" && url.host == "github.com" && (url.path ?: "").startsWith("/smootheggs/ourjong/releases")

    private fun openInBrowser(url: Uri) {
        val host = host ?: return
        try {
            host.activity.startActivity(Intent(Intent.ACTION_VIEW, url).addCategory(Intent.CATEGORY_BROWSABLE))
        } catch (_: ActivityNotFoundException) {
            // No browser on the phone: nothing to open it with.
        }
    }

    private fun blocked() = WebResourceResponse("text/plain", "utf-8", 403, "Blocked", emptyMap(), java.io.ByteArrayInputStream(ByteArray(0)))

    private fun notFound() = WebResourceResponse("text/plain", "utf-8", 404, "Not Found", emptyMap(), java.io.ByteArrayInputStream(ByteArray(0)))

    /** Calls window.<target>.event(kind, id, text) in the page, in order, on the UI thread. */
    private fun pageEvent(target: String, kind: String, id: Int, text: String?) {
        val script = "window.$target&&window.$target.event(${JSONObject.quote(kind)},$id,${if (text == null) "null" else JSONObject.quote(text)})"
        main.post { web?.evaluateJavascript(script, null) }
    }

    /* ---------- The theme: night mode for "Match the phone", and the window behind the page ---------- */

    class RoomBridge {
        @JavascriptInterface
        fun isNight(): Boolean = Table.isNight()

        @JavascriptInterface
        fun setRoom(theme: String) {
            val clean = if (theme == "oled" || theme == "white") theme else "felt"
            main.post {
                if (clean != room) {
                    room = clean
                    app.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putString(KEY_ROOM, clean).apply()
                }
                web?.setBackgroundColor(roomColour(clean))
                host?.showRoom(clean)
            }
        }
    }

    /* ---------- Hosting a table on the Wi-Fi ---------- */

    /** The Wi-Fi table's server, while this tablet hosts one. */
    @Volatile private var lan: LanServer? = null
    private val lanLock = Any()

    /**
     * Called from the page (lanHost.ts) on a background thread: open the table to the Wi-Fi,
     * carry guests' messages, close it. Guests' connections, messages and goodbyes go back to the
     * page as window.__slothLynxLan.event(kind, id, text), in order, on the UI thread.
     */
    class LanBridge {
        @JavascriptInterface
        fun start(): String = synchronized(lanLock) {
            try {
                val server = lan ?: LanServer(files = ::guestFile, events = { kind, id, text -> pageEvent("__slothLynxLan", kind, id, text) }).also { lan = it }
                val port = server.start()
                JSONObject().put("ok", true).put("addresses", JSONArray(LanServer.addresses())).put("port", port).toString()
            } catch (e: Exception) {
                lan?.stop()
                lan = null
                JSONObject().put("ok", false).put("error", "This tablet couldn't open the table to the Wi-Fi.").toString()
            }
        }

        @JavascriptInterface
        fun stop() = synchronized(lanLock) {
            unannounce()
            lan?.stop()
            lan = null
        }

        /** Lets other SlothLynx apps on the Wi-Fi find this table (code ABCD, hosted by `name`). */
        @JavascriptInterface
        fun announce(code: String, name: String) = announceGame(code, name, "")

        /** The same for a board game's table ("chess", "go"…), so other apps list it under that game. */
        @JavascriptInterface
        fun announceGame(code: String, name: String, game: String) = synchronized(lanLock) {
            val port = lan?.port ?: 0
            val kind = if (Regex("[a-z0-9]{2,12}").matches(game)) game else ""
            if (port > 0 && Regex("[A-Z]{4}").matches(code)) announceTable(code, name.take(20), kind, port)
        }

        /** Starts listing the tables other SlothLynx apps host on this Wi-Fi (see __slothLynxFind). */
        @JavascriptInterface
        fun discover() = startDiscovery()

        @JavascriptInterface
        fun stopDiscovery() = endDiscovery()

        @JavascriptInterface
        fun send(id: Int, text: String) {
            lan?.send(id, text)
        }

        @JavascriptInterface
        fun close(id: Int) {
            lan?.close(id)
        }
    }

    /** The game's files for guests' browsers, as GameFiles serves them to this WebView. */
    private fun guestFile(path: String): Pair<ByteArray, String>? {
        val clean = path.trimStart('/').ifEmpty { "index.html" }
        if (clean.contains("..") || clean.contains('\\')) return null
        val assets = app.assets
        val name = if (GameFiles.exists(assets, clean)) clean else if ('.' !in clean.substringAfterLast('/')) "index.html" else return null
        return runCatching { assets.open("www/$name").use { it.readBytes() } to GameFiles.mimeOf(name) }.getOrNull()
    }

    /* ---------- Joining another tablet's table, from this app ---------- */

    /** Sockets to other tablets' tables (the page can't open ws:// itself: its pages are https). */
    private val linksMade = lazy { LanClient(allowLoopback = BuildConfig.DEBUG) { kind, id, text -> pageEvent("__slothLynxLink", kind, id, text) } }
    private val links by linksMade

    /**
     * Called from the page (links.ts, appSocket) on a background thread. Only private-network
     * addresses are accepted (LanClient.validHost); events come back as
     * window.__slothLynxLink.event(kind, id, text).
     */
    class LinkBridge {
        @JavascriptInterface
        fun open(host: String, port: Int): Int = links.open(host, port)

        @JavascriptInterface
        fun send(id: Int, text: String) = links.send(id, text)

        @JavascriptInterface
        fun close(id: Int) = links.close(id)
    }

    /* ---------- The bubble ---------- */

    /**
     * The table in a bubble over other apps (Bubbles.kt). Called from the page on a background
     * thread; answers "ok", "asking" (the notification permission was asked for: tap again once
     * allowed), "blocked" (bubbles are off for the app: settings() opens the switch) or
     * "unsupported".
     */
    class BubbleBridge {
        @JavascriptInterface
        fun open(title: String): String {
            val activity = host?.activity ?: return "unsupported"
            return Bubbles.open(activity, title.take(40).ifBlank { "SlothLynx" })
        }

        @JavascriptInterface
        fun settings() {
            val activity = host?.activity ?: return
            main.post { Bubbles.openSettings(activity) }
        }

        @JavascriptInterface
        fun close() = Bubbles.close(app)

        /** Whether the page is in the bubble now (it can lay itself out for the small window). */
        @JavascriptInterface
        fun inBubble(): Boolean = host is BubbleActivity
    }

    /* ---------- Finding tables on the Wi-Fi (DNS-SD, no permission beyond INTERNET) ---------- */

    private val nsd by lazy { app.getSystemService(Context.NSD_SERVICE) as NsdManager }
    private val nsdLock = Any()
    private var registration: NsdManager.RegistrationListener? = null
    private var discovery: NsdManager.DiscoveryListener? = null
    /** Tables found so far, by service name. */
    private val tables = LinkedHashMap<String, JSONObject>()
    private val toResolve = ArrayDeque<NsdServiceInfo>()
    private var resolving = false

    private fun announceTable(code: String, name: String, game: String, port: Int) {
        unannounce()
        val info = NsdServiceInfo().apply {
            serviceName = "SlothLynx $code"
            serviceType = SERVICE_TYPE
            setPort(port)
            setAttribute("code", code)
            setAttribute("host", name)
            if (game.isNotEmpty()) setAttribute("game", game)
        }
        val listener = object : NsdManager.RegistrationListener {
            override fun onServiceRegistered(info: NsdServiceInfo) {}
            override fun onRegistrationFailed(info: NsdServiceInfo, errorCode: Int) {}
            override fun onServiceUnregistered(info: NsdServiceInfo) {}
            override fun onUnregistrationFailed(info: NsdServiceInfo, errorCode: Int) {}
        }
        runCatching {
            nsd.registerService(info, NsdManager.PROTOCOL_DNS_SD, listener)
            registration = listener
        }
    }

    private fun unannounce() {
        registration?.let { runCatching { nsd.unregisterService(it) } }
        registration = null
    }

    private fun startDiscovery() = synchronized(nsdLock) {
        if (discovery != null) {
            pushTables()
            return@synchronized
        }
        val listener = object : NsdManager.DiscoveryListener {
            override fun onDiscoveryStarted(serviceType: String) {}
            override fun onDiscoveryStopped(serviceType: String) {}
            override fun onStartDiscoveryFailed(serviceType: String, errorCode: Int) {
                synchronized(nsdLock) { discovery = null }
            }
            override fun onStopDiscoveryFailed(serviceType: String, errorCode: Int) {}
            override fun onServiceFound(info: NsdServiceInfo) {
                synchronized(nsdLock) {
                    // A busy (or hostile) network can announce many services: keep a short queue.
                    if (toResolve.size < MAX_FOUND) toResolve.addLast(info)
                    resolveNext()
                }
            }
            override fun onServiceLost(info: NsdServiceInfo) {
                synchronized(nsdLock) {
                    if (tables.remove(info.serviceName) != null) pushTables()
                }
            }
        }
        discovery = listener
        runCatching { nsd.discoverServices(SERVICE_TYPE, NsdManager.PROTOCOL_DNS_SD, listener) }.onFailure { discovery = null }
    }

    private fun endDiscovery() = synchronized(nsdLock) {
        discovery?.let { runCatching { nsd.stopServiceDiscovery(it) } }
        discovery = null
        toResolve.clear()
        tables.clear()
    }

    /** NsdManager resolves one service at a time, so found services wait their turn. */
    private fun resolveNext() {
        if (resolving || discovery == null) return
        val next = toResolve.removeFirstOrNull() ?: return
        resolving = true
        @Suppress("DEPRECATION")
        runCatching {
            nsd.resolveService(next, object : NsdManager.ResolveListener {
                override fun onResolveFailed(info: NsdServiceInfo, errorCode: Int) = resolved(null)
                override fun onServiceResolved(info: NsdServiceInfo) = resolved(info)
            })
        }.onFailure { resolved(null) }
    }

    private fun resolved(info: NsdServiceInfo?) = synchronized(nsdLock) {
        resolving = false
        // Finding stopped while this was being resolved: nothing to list it in.
        if (discovery == null) return@synchronized
        @Suppress("DEPRECATION")
        val address = info?.host?.hostAddress
        val code = info?.attributes?.get("code")?.let { String(it, Charsets.UTF_8) }
        if (info != null && address != null && LanClient.validHost(address) && code != null && Regex("[A-Z]{4}").matches(code)) {
            val host = info.attributes["host"]?.let { String(it, Charsets.UTF_8).take(20) } ?: ""
            val game = info.attributes["game"]?.let { String(it, Charsets.UTF_8) }?.takeIf { Regex("[a-z0-9]{2,12}").matches(it) } ?: "mahjong"
            if (tables.size >= MAX_FOUND && info.serviceName !in tables) return@synchronized resolveNext()
            tables[info.serviceName] = JSONObject().put("code", code).put("host", host).put("game", game).put("address", address).put("port", info.port)
            pushTables()
        }
        resolveNext()
    }

    /** Hands the page the tables found: window.__slothLynxFind.event("tables", 0, json). */
    private fun pushTables() = pageEvent("__slothLynxFind", "tables", 0, JSONArray(tables.values.toList()).toString())
}
