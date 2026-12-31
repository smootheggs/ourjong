package app.ourjong

import java.io.BufferedInputStream
import java.io.ByteArrayOutputStream
import java.io.IOException
import java.io.InputStream
import java.io.OutputStream
import java.net.Inet4Address
import java.net.InetSocketAddress
import java.net.NetworkInterface
import java.net.ServerSocket
import java.net.Socket
import java.net.SocketTimeoutException
import java.security.MessageDigest
import java.util.Base64
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.atomic.AtomicInteger

/**
 * The small server a tablet runs while it hosts a table on the Wi-Fi. Plain Java sockets, no
 * Android classes, so it can be tested on any JVM.
 *
 *   GET /…      the game itself (from the APK), for guests' phones: they scan a code and play in
 *               their browser, no app needed;
 *   WS  /room   a guest's connection. Each text frame goes to the host page through `events`
 *               ("open", "message", "close"), and the page answers through `send` and `close`.
 *
 * The room itself runs in the host page (@ourjong/rooms); this only carries text. Guests are
 * capped, frames are capped, and a guest that goes silent for two minutes is dropped (browsers
 * ping every 15 s). Only pages it served itself may open a room socket.
 */
class LanServer(
    /** The file at a path ("/" is index.html), with its MIME type, or null for none. */
    private val files: (String) -> Pair<ByteArray, String>?,
    /** "open", "message" (with the text) or "close", for guest `id`. Called on a worker thread. */
    private val events: (kind: String, id: Int, text: String?) -> Unit,
) {
    private var server: ServerSocket? = null
    private val guests = ConcurrentHashMap<Int, Guest>()
    private val slots = java.util.concurrent.Semaphore(MAX_CONNECTIONS)
    private val admit = Any()
    private val nextId = AtomicInteger(1)

    val port: Int get() = server?.localPort ?: 0
    val running: Boolean get() = server?.isClosed == false

    /** Listens on the first free port from [first]; returns it. Throws IOException if none is. */
    @Synchronized
    fun start(first: Int = DEFAULT_PORT): Int {
        server?.takeIf { !it.isClosed }?.let { return it.localPort }
        var lastError: IOException? = null
        for (port in first until first + 10) {
            try {
                val socket = ServerSocket()
                socket.reuseAddress = true
                socket.bind(InetSocketAddress(port))
                server = socket
                Thread({ acceptLoop(socket) }, "lan-accept").apply { isDaemon = true }.start()
                return port
            } catch (e: IOException) {
                lastError = e
            }
        }
        throw lastError ?: IOException("No free port")
    }

    /** Closes every guest and stops listening. */
    @Synchronized
    fun stop() {
        runCatching { server?.close() }
        server = null
        for (guest in guests.values) guest.shut()
        guests.clear()
    }

    /** Sends one text frame to a guest (ignored if it has gone). */
    fun send(id: Int, text: String) {
        guests[id]?.sendText(text)
    }

    /** Closes a guest's connection (with a proper close frame, so the browser knows why). */
    fun close(id: Int) {
        guests[id]?.closeWith(1000)
    }

    private fun acceptLoop(socket: ServerSocket) {
        while (!socket.isClosed) {
            val client = try {
                socket.accept()
            } catch (e: IOException) {
                break
            }
            // One thread per connection, and only so many at once: guests and their page loads fit
            // easily; a flood of half-open connections from the Wi-Fi is turned away at the door.
            if (!slots.tryAcquire()) {
                runCatching { client.close() }
                continue
            }
            try {
                Thread({
                    try {
                        handle(client)
                    } finally {
                        slots.release()
                    }
                }, "lan-conn").apply { isDaemon = true }.start()
            } catch (e: Throwable) {
                slots.release()
                runCatching { client.close() }
            }
        }
    }

    private fun handle(socket: Socket) {
        socket.use { s ->
            try {
                s.soTimeout = HEADER_TIMEOUT_MS
                s.tcpNoDelay = true
                val input = BufferedInputStream(s.getInputStream())
                val output = s.getOutputStream()
                val request = readRequest(input) ?: return
                if (request.headers["upgrade"]?.lowercase() == "websocket") {
                    upgrade(s, input, output, request)
                } else {
                    serveFile(output, request)
                }
            } catch (_: IOException) {
                // The phone went away mid-request: nothing to do.
            }
        }
    }

    /* ---------- HTTP ---------- */

    private class Request(val method: String, val path: String, val headers: Map<String, String>)

    /** The request line and headers, or null for anything malformed or too big. */
    private fun readRequest(input: InputStream): Request? {
        val head = ByteArrayOutputStream()
        var matched = 0
        while (matched < 4) {
            val b = input.read()
            if (b < 0) return null
            head.write(b)
            if (head.size() > MAX_HEADER_BYTES) return null
            matched = when {
                (matched == 0 || matched == 2) && b == '\r'.code -> matched + 1
                (matched == 1 || matched == 3) && b == '\n'.code -> matched + 1
                b == '\r'.code -> 1
                else -> 0
            }
        }
        val lines = head.toString(Charsets.ISO_8859_1).split("\r\n")
        val parts = lines.firstOrNull()?.split(" ") ?: return null
        if (parts.size != 3 || !parts[2].startsWith("HTTP/1.")) return null
        val headers = HashMap<String, String>()
        for (line in lines.drop(1)) {
            val colon = line.indexOf(':')
            if (colon > 0) headers[line.substring(0, colon).trim().lowercase()] = line.substring(colon + 1).trim()
        }
        return Request(parts[0], parts[1], headers)
    }

    private fun serveFile(output: OutputStream, request: Request) {
        if (request.method != "GET" && request.method != "HEAD") {
            return respond(output, 405, "text/plain", "Method not allowed".toByteArray(), request.method == "HEAD")
        }
        val path = request.path.substringBefore('?').substringBefore('#')
        val file = if (path.contains("..")) null else files(path)
        if (file == null) return respond(output, 404, "text/plain", "Not found".toByteArray(), request.method == "HEAD")
        respond(output, 200, file.second, file.first, request.method == "HEAD")
    }

    private fun respond(output: OutputStream, status: Int, type: String, body: ByteArray, headOnly: Boolean) {
        val reason = when (status) { 200 -> "OK"; 404 -> "Not Found"; 403 -> "Forbidden"; 405 -> "Method Not Allowed"; 503 -> "Service Unavailable"; else -> "Error" }
        val text = if (type.startsWith("text/") || type.endsWith("javascript") || type.endsWith("json") || type.endsWith("svg+xml")) "$type; charset=utf-8" else type
        val head = "HTTP/1.1 $status $reason\r\nContent-Type: $text\r\nContent-Length: ${body.size}\r\n" +
            "Cache-Control: no-cache\r\nX-Content-Type-Options: nosniff\r\nConnection: close\r\n\r\n"
        output.write(head.toByteArray(Charsets.ISO_8859_1))
        if (!headOnly) output.write(body)
        output.flush()
    }

    /* ---------- WebSocket ---------- */

    private fun upgrade(socket: Socket, input: InputStream, output: OutputStream, request: Request) {
        val key = request.headers["sec-websocket-key"]
        val origin = request.headers["origin"]
        val host = request.headers["host"]
        val path = request.path.substringBefore('?')
        // Only the game pages this server handed out may sit down at the table: the page's origin
        // is this server, and this server is reached by one of this tablet's own addresses (the
        // QR code's). A name in Host is a web page elsewhere rebinding its name to this tablet.
        val sameSite = origin == null || (host != null && origin == "http://$host")
        val ownAddress = host != null && host.substringBefore(':') in addresses()
        if (request.method != "GET" || path != "/room" || key == null || !sameSite || !ownAddress) {
            return respond(output, 403, "text/plain", "Forbidden".toByteArray(), false)
        }

        val accept = Base64.getEncoder().encodeToString(
            MessageDigest.getInstance("SHA-1").digest((key + WS_GUID).toByteArray(Charsets.ISO_8859_1)),
        )
        // Known before the guest hears back, so stopping the table always reaches it.
        val id = nextId.getAndIncrement()
        val guest = Guest(socket, output)
        // Counted and seated in one step, so two guests can't both take the last chair.
        val seated = synchronized(admit) {
            if (guests.size >= MAX_GUESTS) false else true.also { guests[id] = guest }
        }
        if (!seated) return respond(output, 503, "text/plain", "The table is full".toByteArray(), false)
        if (server?.isClosed != false) {
            guests.remove(id)
            return
        }
        output.write(
            ("HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n" +
                "Sec-WebSocket-Accept: $accept\r\n\r\n").toByteArray(Charsets.ISO_8859_1),
        )
        output.flush()
        socket.soTimeout = IDLE_TIMEOUT_MS
        events("open", id, null)
        try {
            readFrames(input, guest) { text -> events("message", id, text) }
        } catch (_: SocketTimeoutException) {
            // Silent for too long: treat it as gone.
        } catch (_: IOException) {
        } finally {
            guests.remove(id)
            guest.shut()
            events("close", id, null)
        }
    }

    /** Reads frames until the guest closes; whole text messages go to [onText]. */
    private fun readFrames(input: InputStream, guest: Guest, onText: (String) -> Unit) {
        val message = ByteArrayOutputStream()
        var inText = false
        while (true) {
            val b0 = input.read()
            val b1 = input.read()
            if (b0 < 0 || b1 < 0) return
            val fin = (b0 and 0x80) != 0
            val opcode = b0 and 0x0F
            if ((b0 and 0x70) != 0) return guest.closeWith(1002) // no extensions were agreed
            if ((b1 and 0x80) == 0) return guest.closeWith(1002) // browsers must mask
            var length = (b1 and 0x7F).toLong()
            if (length == 126L) length = readNumber(input, 2)
            else if (length == 127L) length = readNumber(input, 8)
            if (length < 0 || length > MAX_FRAME_BYTES) return guest.closeWith(1009)
            val mask = readExactly(input, 4)
            val payload = readExactly(input, length.toInt())
            for (i in payload.indices) payload[i] = (payload[i].toInt() xor mask[i % 4].toInt()).toByte()

            when (opcode) {
                0x1, 0x0 -> {
                    if (opcode == 0x1) {
                        if (inText) return guest.closeWith(1002)
                        message.reset()
                        inText = true
                    } else if (!inText) return guest.closeWith(1002)
                    message.write(payload)
                    if (message.size() > MAX_FRAME_BYTES) return guest.closeWith(1009)
                    if (fin) {
                        inText = false
                        onText(message.toString(Charsets.UTF_8.name()))
                    }
                }
                0x2 -> return guest.closeWith(1003) // text only
                0x8 -> return guest.closeWith(1000)
                0x9 -> if (fin && payload.size <= 125) guest.sendFrame(0xA, payload) // pong
                0xA -> Unit
                else -> return guest.closeWith(1002)
            }
        }
    }

    private fun readNumber(input: InputStream, bytes: Int): Long {
        var value = 0L
        for (b in readExactly(input, bytes)) value = (value shl 8) or (b.toLong() and 0xFF)
        return value
    }

    private fun readExactly(input: InputStream, n: Int): ByteArray {
        val out = ByteArray(n)
        var read = 0
        while (read < n) {
            val got = input.read(out, read, n - read)
            if (got < 0) throw IOException("closed")
            read += got
        }
        return out
    }

    /** One guest's socket. Writes are serialized; the server never masks. */
    private class Guest(private val socket: Socket, private val output: OutputStream) {
        @Volatile private var open = true

        fun sendText(text: String) = sendFrame(0x1, text.toByteArray(Charsets.UTF_8))

        @Synchronized
        fun sendFrame(opcode: Int, payload: ByteArray) {
            if (!open) return
            try {
                val header = ByteArrayOutputStream()
                header.write(0x80 or opcode)
                when {
                    payload.size < 126 -> header.write(payload.size)
                    payload.size < 65536 -> {
                        header.write(126)
                        header.write(payload.size shr 8)
                        header.write(payload.size and 0xFF)
                    }
                    else -> {
                        header.write(127)
                        for (shift in 56 downTo 0 step 8) header.write(((payload.size.toLong() shr shift) and 0xFF).toInt())
                    }
                }
                output.write(header.toByteArray())
                output.write(payload)
                output.flush()
            } catch (_: IOException) {
                shut()
            }
        }

        fun closeWith(code: Int) {
            sendFrame(0x8, byteArrayOf((code shr 8).toByte(), (code and 0xFF).toByte()))
            shut()
        }

        fun shut() {
            open = false
            runCatching { socket.close() }
        }
    }

    companion object {
        const val DEFAULT_PORT = 8765
        const val MAX_GUESTS = 12
        /** Connections handled at once: every guest's table, plus their page loading its files. */
        const val MAX_CONNECTIONS = 32
        const val MAX_FRAME_BYTES = 256 * 1024
        const val MAX_HEADER_BYTES = 16 * 1024
        const val HEADER_TIMEOUT_MS = 10_000
        /** A guest silent this long is gone (browsers ping every 15 s, the app every 20 s). */
        const val IDLE_TIMEOUT_MS = 120_000
        private const val WS_GUID = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11"

        /** This device's IPv4 addresses on its networks (Wi-Fi, hotspot, Ethernet), not loopback. */
        fun addresses(): List<String> = runCatching {
            NetworkInterface.getNetworkInterfaces().toList()
                .filter { it.isUp && !it.isLoopback }
                // The Wi-Fi itself first: a phone also has Wi-Fi Direct (p2p), mobile data and VPN
                // addresses, and a guest given one of those waits for a connection that never comes.
                .sortedBy { interfaceRank(it.name ?: "") }
                .flatMap { it.inetAddresses.toList() }
                .filterIsInstance<Inet4Address>()
                .filter { !it.isLoopbackAddress && !it.isLinkLocalAddress }
                .mapNotNull { it.hostAddress }
                }.getOrDefault(emptyList())

        /** wlan0 before a hotspot or Ethernet, and those before p2p, mobile data and VPN tunnels. */
        fun interfaceRank(name: String): Int = when {
            name.startsWith("wlan") -> 0
            name.startsWith("swlan") || name.startsWith("ap") || name.startsWith("eth") -> 1
            name.startsWith("p2p") || name.startsWith("rmnet") || name.startsWith("ccmni") || name.startsWith("tun") || name.startsWith("ppp") -> 3
            else -> 2
        }
    }
}
