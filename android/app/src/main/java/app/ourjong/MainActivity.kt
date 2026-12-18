package app.ourjong

import android.annotation.SuppressLint
import android.content.Context
import android.content.res.Configuration
import android.graphics.Color
import android.net.nsd.NsdManager
import android.net.nsd.NsdServiceInfo
import android.os.Build
import android.os.Bundle
import android.view.WindowManager
import android.webkit.JavascriptInterface
import android.webkit.RenderProcessGoneDetail
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.activity.ComponentActivity
import androidx.activity.OnBackPressedCallback
import android.widget.FrameLayout
import org.json.JSONArray
import org.json.JSONObject
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import androidx.webkit.WebViewAssetLoader

/**
 * SlothLynx (formerly Ourjong): the web game (apps/client) carried inside the APK and shown full screen.
 *
 * Pages are served from the APK's assets at https://appassets.androidplatform.net/, a name only
 * this WebView answers; any other page or file request gets an empty answer, and links that would
 * leave the game are ignored. The one use of the INTERNET permission is Play Together: the room
 * socket to the online server (wss://…/room, which the page opens itself), and the small server a
 * tablet runs while it hosts a table on the Wi-Fi (LanServer, through the SlothLynxLan bridge),
 * announced on the Wi-Fi so other SlothLynx apps find it, and joined from them (LanClient,
 * through the SlothLynxLink bridge).
 */
class MainActivity : ComponentActivity() {

    private lateinit var web: WebView
    private lateinit var frame: FrameLayout

    /** The theme the page last asked for ("felt", "oled" or "white"), kept for the next start. */
    private var room = "felt"

    @SuppressLint("SetJavaScriptEnabled", "JavascriptInterface")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        room = getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString(KEY_ROOM, "felt") ?: "felt"
        night = isNight()
        val ground = roomColour(room)
        window.decorView.setBackgroundColor(ground)
        // A game in progress keeps the screen on.
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)

        val loader = WebViewAssetLoader.Builder()
            .addPathHandler("/", GameFiles(assets))
            .build()

        web = WebView(this).apply {
            setBackgroundColor(ground)
            settings.apply {
                javaScriptEnabled = true
                domStorageEnabled = true          // names and difficulty are kept in localStorage
                mediaPlaybackRequiresUserGesture = false
                allowFileAccess = false
                allowContentAccess = false
                setSupportMultipleWindows(false)
                setGeolocationEnabled(false)
            }
            webViewClient = object : WebViewClient() {
                override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): WebResourceResponse? =
                    if (request.url.host == HOST) loader.shouldInterceptRequest(request.url) else blocked()

                override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean =
                    request.url.host != HOST

                // A fresh page doesn't know the safe areas yet: tell it again.
                override fun onPageFinished(view: WebView, url: String) = pushSafeArea()

                // Android may end the page's renderer in the background to free memory. Instead
                // of closing the app, start the page again: a table in progress comes back from
                // what the page saved (see apps/client/src/network/resume.ts).
                override fun onRenderProcessGone(view: WebView, detail: RenderProcessGoneDetail): Boolean {
                    recreate()
                    return true
                }
            }
            // The page's only way to talk to the app: night mode for "Match the phone", and the
            // theme it shows, so the window behind it and the bar icons match. Only the game's
            // own pages from the APK are ever loaded here (see shouldInterceptRequest).
            addJavascriptInterface(this@MainActivity.RoomBridge(), "SlothLynxRoom")
            // Hosting a table on the Wi-Fi (see LanBridge and apps/client/src/network/lanHost.ts).
            addJavascriptInterface(this@MainActivity.LanBridge(), "SlothLynxLan")
            // Joining another tablet's table from this app (see LinkBridge).
            addJavascriptInterface(this@MainActivity.LinkBridge(), "SlothLynxLink")
        }
        // Full screen, edge to edge: the system bars hide (a swipe from the edge shows them for a
        // moment) and the page's own felt runs right up to the screen's edges, camera cut-out
        // included. The page keeps its buttons and text clear of the cut-out itself, using the
        // safe-area sizes this activity hands it as CSS variables (see pushSafeArea).
        frame = FrameLayout(this).apply {
            setBackgroundColor(ground)
            addView(web, FrameLayout.LayoutParams(FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT))
        }
        setContentView(frame)
        WindowCompat.setDecorFitsSystemWindows(window, false)
        window.attributes = window.attributes.apply {
            layoutInDisplayCutoutMode =
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_ALWAYS
                else WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES
        }
        ViewCompat.setOnApplyWindowInsetsListener(frame) { _, insets ->
            val cut = insets.getInsets(WindowInsetsCompat.Type.displayCutout())
            val bars = insets.getInsets(WindowInsetsCompat.Type.systemBars())
            val density = resources.displayMetrics.density
            safeArea = floatArrayOf(
                maxOf(cut.top, bars.top) / density,
                maxOf(cut.right, bars.right) / density,
                maxOf(cut.bottom, bars.bottom) / density,
                maxOf(cut.left, bars.left) / density,
            )
            pushSafeArea()
            insets
        }
        hideSystemBars()
        showRoom(room)

        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                // At the first page, Back sends the app to the background instead of closing it:
                // closing would end a table in progress (the game lives in the page), and the
                // other players would be left waiting at a table that no longer exists.
                if (web.canGoBack()) web.goBack() else moveTaskToBack(true)
            }
        })

        if (savedInstanceState == null || web.restoreState(savedInstanceState) == null) {
            web.loadUrl("https://$HOST/index.html")
        }
    }

    override fun onSaveInstanceState(outState: Bundle) {
        super.onSaveInstanceState(outState)
        web.saveState(outState)
    }

    /** Night mode switched (uiMode is in configChanges, so the page stays): tell the page. */
    private var night = false

    override fun onConfigurationChanged(newConfig: Configuration) {
        super.onConfigurationChanged(newConfig)
        val nowNight = isNight(newConfig)
        if (nowNight != night) {
            night = nowNight
            if (::web.isInitialized) web.evaluateJavascript("window.dispatchEvent(new Event('oj-uimode'))", null)
        }
    }

    private fun isNight(config: Configuration = resources.configuration) =
        (config.uiMode and Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES

    /** Paints the window behind the page and sets the bar icons for a theme. UI thread only. */
    private fun showRoom(theme: String) {
        val colour = roomColour(theme)
        window.decorView.setBackgroundColor(colour)
        if (::frame.isInitialized) frame.setBackgroundColor(colour)
        if (::web.isInitialized) web.setBackgroundColor(colour)
        WindowInsetsControllerCompat(window, window.decorView).apply {
            // Dark icons on White, light icons on the felt and OLED black (when a swipe shows the bars).
            isAppearanceLightStatusBars = theme == "white"
            isAppearanceLightNavigationBars = theme == "white"
        }
    }

    /** Called from the page's JavaScript, on a background thread. */
    inner class RoomBridge {
        @JavascriptInterface
        fun isNight(): Boolean = this@MainActivity.isNight()

        @JavascriptInterface
        fun setRoom(theme: String) {
            val clean = if (theme == "oled" || theme == "white") theme else "felt"
            runOnUiThread {
                if (clean != room) {
                    room = clean
                    getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putString(KEY_ROOM, clean).apply()
                }
                showRoom(clean)
            }
        }
    }

    /** The Wi-Fi table's server, while this tablet hosts one. */
    private var lan: LanServer? = null

    /**
     * Called from the page (lanHost.ts) on a background thread: open the table to the Wi-Fi,
     * carry guests' messages, close it. Guests' connections, messages and goodbyes go back to the
     * page as window.__slothLynxLan.event(kind, id, text), in order, on the UI thread.
     */
    inner class LanBridge {
        @JavascriptInterface
        fun start(): String = synchronized(this@MainActivity) {
            try {
                val server = lan ?: LanServer(files = this@MainActivity::guestFile, events = this@MainActivity::toPage).also { lan = it }
                val port = server.start()
                val addresses = JSONArray(LanServer.addresses())
                JSONObject().put("ok", true).put("addresses", addresses).put("port", port).toString()
            } catch (e: Exception) {
                lan?.stop()
                lan = null
                JSONObject().put("ok", false).put("error", "This tablet couldn't open the table to the Wi-Fi.").toString()
            }
        }

        @JavascriptInterface
        fun stop() = synchronized(this@MainActivity) {
            unannounce()
            lan?.stop()
            lan = null
        }

        /** Lets other SlothLynx apps on the Wi-Fi find this table (code ABCD, hosted by `name`). */
        @JavascriptInterface
        fun announce(code: String, name: String) = announceGame(code, name, "")

        /** The same for a board game's table ("chess", "go"…), so other apps list it under that game. */
        @JavascriptInterface
        fun announceGame(code: String, name: String, game: String) = synchronized(this@MainActivity) {
            val port = lan?.port ?: 0
            val kind = if (Regex("[a-z]{2,10}").matches(game)) game else ""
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

    /** A guest's event, handed to the page. */
    private fun toPage(kind: String, id: Int, text: String?) = pageEvent("__slothLynxLan", kind, id, text)

    /** Calls window.<target>.event(kind, id, text) in the page, in order, on the UI thread. */
    private fun pageEvent(target: String, kind: String, id: Int, text: String?) {
        val script = "window.$target&&window.$target.event(${JSONObject.quote(kind)},$id,${if (text == null) "null" else JSONObject.quote(text)})"
        runOnUiThread { if (::web.isInitialized) web.evaluateJavascript(script, null) }
    }

    /* ---------- Joining another tablet's table, from this app ---------- */

    /** Sockets to other tablets' tables (this page can't open ws:// itself: its pages are https). */
    private val links by lazy { LanClient { kind, id, text -> pageEvent("__slothLynxLink", kind, id, text) } }

    /**
     * Called from the page (links.ts, appSocket) on a background thread. Only private-network
     * addresses are accepted (LanClient.validHost); events come back as
     * window.__slothLynxLink.event(kind, id, text).
     */
    inner class LinkBridge {
        @JavascriptInterface
        fun open(host: String, port: Int): Int = links.open(host, port)

        @JavascriptInterface
        fun send(id: Int, text: String) = links.send(id, text)

        @JavascriptInterface
        fun close(id: Int) = links.close(id)
    }

    /* ---------- Finding tables on the Wi-Fi (DNS-SD, no permission beyond INTERNET) ---------- */

    private val nsd by lazy { getSystemService(Context.NSD_SERVICE) as NsdManager }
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
                    toResolve.addLast(info)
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
        @Suppress("DEPRECATION")
        val address = info?.host?.hostAddress
        val code = info?.attributes?.get("code")?.let { String(it, Charsets.UTF_8) }
        if (info != null && address != null && LanClient.validHost(address) && code != null && Regex("[A-Z]{4}").matches(code)) {
            val host = info.attributes["host"]?.let { String(it, Charsets.UTF_8).take(20) } ?: ""
            val game = info.attributes["game"]?.let { String(it, Charsets.UTF_8) }?.takeIf { Regex("[a-z]{2,10}").matches(it) } ?: "mahjong"
            tables[info.serviceName] = JSONObject().put("code", code).put("host", host).put("game", game).put("address", address).put("port", info.port)
            pushTables()
        }
        resolveNext()
    }

    /** Hands the page the tables found: window.__slothLynxFind.event("tables", 0, json). */
    private fun pushTables() = pageEvent("__slothLynxFind", "tables", 0, JSONArray(tables.values.toList()).toString())

    /** The game's files for guests' browsers, as GameFiles serves them to this WebView. */
    private fun guestFile(path: String): Pair<ByteArray, String>? {
        val clean = path.trimStart('/').ifEmpty { "index.html" }
        if (clean.contains("..") || clean.contains('\\')) return null
        val name = if (GameFiles.exists(assets, clean)) clean else if ('.' !in clean.substringAfterLast('/')) "index.html" else return null
        return runCatching { assets.open("www/$name").use { it.readBytes() } to GameFiles.mimeOf(name) }.getOrNull()
    }

    override fun onResume() {
        super.onResume()
        web.onResume()
        hideSystemBars()
    }

    /** The safe areas in CSS pixels: top, right, bottom, left. */
    private var safeArea = floatArrayOf(0f, 0f, 0f, 0f)

    /**
     * Hands the page the space taken by the camera cut-out (and any bars on screen) as the CSS
     * variables --oj-safe-top/right/bottom/left, which the page's --safe-* sizes read.
     */
    private fun pushSafeArea() {
        if (!::web.isInitialized) return
        val (top, right, bottom, left) = safeArea.map { "%.1fpx".format(java.util.Locale.ROOT, it) }
        web.evaluateJavascript(
            "(function(s){s.setProperty('--oj-safe-top','$top');s.setProperty('--oj-safe-right','$right');" +
                "s.setProperty('--oj-safe-bottom','$bottom');s.setProperty('--oj-safe-left','$left');})(document.documentElement.style)",
            null,
        )
    }

    private fun hideSystemBars() {
        WindowInsetsControllerCompat(window, window.decorView).apply {
            systemBarsBehavior = WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
            hide(WindowInsetsCompat.Type.systemBars())
        }
    }

    override fun onPause() {
        web.onPause()
        super.onPause()
    }

    override fun onDestroy() {
        endDiscovery()
        unannounce()
        links.closeAll()
        lan?.stop()
        lan = null
        web.destroy()
        super.onDestroy()
    }

    private companion object {
        const val HOST = WebViewAssetLoader.DEFAULT_DOMAIN
        const val PREFS = "slothlynx"
        /** How SlothLynx tables announce themselves on the Wi-Fi. */
        const val SERVICE_TYPE = "_slothlynx._tcp"
        const val KEY_ROOM = "room"
        /** The ground behind the page for each theme, so there's no flash of another colour. */
        fun roomColour(theme: String): Int = when (theme) {
            "oled" -> Color.BLACK
            "white" -> Color.WHITE
            else -> Color.parseColor("#12382D") // the felt's splash green
        }
        /** Anything outside the game gets an empty answer instead of a network request. */
        fun blocked() = WebResourceResponse("text/plain", "utf-8", 403, "Blocked", emptyMap(), java.io.ByteArrayInputStream(ByteArray(0)))
    }
}

/** Serves files from assets/www, with "/" as index.html and unknown paths falling back to it. */
class GameFiles(private val assets: android.content.res.AssetManager) : WebViewAssetLoader.PathHandler {
    override fun handle(path: String): WebResourceResponse? {
        val clean = path.trimStart('/').ifEmpty { "index.html" }
        if (clean.contains("..") || clean.contains('\\')) return null
        val name = clean.takeIf { exists(assets, it) } ?: if ('.' !in clean.substringAfterLast('/')) "index.html" else return null
        return runCatching {
            WebResourceResponse(mimeOf(name), if (isText(name)) "utf-8" else null, assets.open("www/$name"))
        }.getOrNull()
    }

    private fun isText(name: String) = name.substringAfterLast('.') in setOf("html", "js", "css", "json", "svg", "webmanifest", "txt")

    companion object {
        fun exists(assets: android.content.res.AssetManager, name: String): Boolean = runCatching { assets.open("www/$name").close(); true }.getOrDefault(false)

        fun mimeOf(name: String): String = when (name.substringAfterLast('.').lowercase()) {
            "html" -> "text/html"
            "js", "mjs" -> "text/javascript"
            "css" -> "text/css"
            "json", "webmanifest" -> "application/json"
            "svg" -> "image/svg+xml"
            "png" -> "image/png"
            "jpg", "jpeg" -> "image/jpeg"
            "webp" -> "image/webp"
            "ico" -> "image/x-icon"
            "mp3" -> "audio/mpeg"
            "wav" -> "audio/wav"
            "ogg" -> "audio/ogg"
            "woff2" -> "font/woff2"
            "woff" -> "font/woff"
            "ttf" -> "font/ttf"
            "wasm" -> "application/wasm"
            else -> "application/octet-stream"
        }
    }
}
