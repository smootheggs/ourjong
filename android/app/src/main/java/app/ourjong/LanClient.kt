package app.ourjong

import java.io.BufferedInputStream
import java.io.ByteArrayOutputStream
import java.io.IOException
import java.io.InputStream
import java.io.OutputStream
import java.net.InetSocketAddress
import java.net.Socket
import java.security.MessageDigest
import java.security.SecureRandom
import java.util.Base64
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.atomic.AtomicInteger

/**
 * The app's side of joining a table that another tablet hosts on the Wi-Fi: a WebSocket client
 * for LanServer's /room, on plain Java sockets (no Android classes, so it is tested on a JVM).
 *
 * The page can't open ws:// itself (its own pages are https, and a secure page may not open an
 * insecure socket), so it asks the app through the SlothLynxLink bridge, and the app carries the
 * frames. Each connection reports "open", "message" (with the text), and "close" through `events`,
 * from its own thread; a connection that never opens reports only "close".
 */
class LanClient(
    /** Debug builds may reach 127.0.0.1 (a host on the same device, in tests); release builds may not. */
    private val allowLoopback: Boolean = false,
    private val events: (kind: String, id: Int, text: String?) -> Unit,
) {
    private val links = ConcurrentHashMap<Int, Link>()
    private val nextId = AtomicInteger(1)

    /** Starts connecting to ws://host:port/room and returns the connection's id at once. */
    fun open(host: String, port: Int): Int {
        val id = nextId.getAndIncrement()
        val link = Link(id, host, port)
        links[id] = link
        Thread({ link.run() }, "lan-link-$id").apply { isDaemon = true }.start()
        return id
    }

    fun send(id: Int, text: String) {
        links[id]?.sendText(text)
    }

    fun close(id: Int) {
        links[id]?.closeWith(1000)
    }

    /** Closes every connection (the page went away). */
    fun closeAll() {
        for (link in links.values) link.closeWith(1001)
    }

    private inner class Link(val id: Int, val host: String, val port: Int) {
        private val socket = Socket()
        private var output: OutputStream? = null
        @Volatile private var open = false
        @Volatile private var closed = false

        fun run() {
            try {
                if (!validHost(host, allowLoopback) || port !in 1..65535) throw IOException("bad address")
                socket.connect(InetSocketAddress(host, port), CONNECT_TIMEOUT_MS)
                socket.tcpNoDelay = true
                socket.soTimeout = HANDSHAKE_TIMEOUT_MS
                val input = BufferedInputStream(socket.getInputStream())
                val out = socket.getOutputStream()
                val key = ByteArray(16).also { random.nextBytes(it) }.let { Base64.getEncoder().encodeToString(it) }
                val hostHeader = "$host:$port"
                out.write(
                    ("GET /room HTTP/1.1\r\nHost: $hostHeader\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n" +
                        "Sec-WebSocket-Key: $key\r\nSec-WebSocket-Version: 13\r\nOrigin: http://$hostHeader\r\n\r\n").toByteArray(Charsets.ISO_8859_1),
                )
                out.flush()
                val head = readHead(input) ?: throw IOException("no answer")
                val lines = head.split("\r\n")
                if (lines.firstOrNull()?.split(" ")?.getOrNull(1) != "101") throw IOException("refused")
                val accept = lines.drop(1).firstOrNull { it.lowercase().startsWith("sec-websocket-accept:") }?.substringAfter(':')?.trim()
                val expected = Base64.getEncoder().encodeToString(MessageDigest.getInstance("SHA-1").digest((key + WS_GUID).toByteArray(Charsets.ISO_8859_1)))
                if (accept != expected) throw IOException("bad handshake")
                // The host drops a silent guest after a minute; the page pings every 15 s.
                socket.soTimeout = IDLE_TIMEOUT_MS
                synchronized(this) {
                    output = out
                    open = !closed
                }
                if (!open) return
                events("open", id, null)
                // A ping of our own every 20 s, so the host hears from us even while the page's
                // timers are slowed down in the background.
                Thread({
                    while (open) {
                        try {
                            Thread.sleep(KEEPALIVE_MS)
                        } catch (_: InterruptedException) {
                            break
                        }
                        sendFrame(0x9, ByteArray(0))
                    }
                }, "lan-link-$id-ping").apply { isDaemon = true }.start()
                readFrames(input)
            } catch (_: IOException) {
            } finally {
                closed = true
                open = false
                links.remove(id)
                runCatching { socket.close() }
                events("close", id, null)
            }
        }

        private fun readFrames(input: InputStream) {
            val message = ByteArrayOutputStream()
            var inText = false
            while (!closed) {
                val b0 = input.read()
                val b1 = input.read()
                if (b0 < 0 || b1 < 0) return
                val fin = (b0 and 0x80) != 0
                val opcode = b0 and 0x0F
                if ((b1 and 0x80) != 0) return closeWith(1002) // a server never masks
                var length = (b1 and 0x7F).toLong()
                if (length == 126L) length = readNumber(input, 2)
                else if (length == 127L) length = readNumber(input, 8)
                if (length < 0 || length > LanServer.MAX_FRAME_BYTES) return closeWith(1009)
                // Control frames (close, ping, pong) are short and whole (RFC 6455 5.5).
                if (opcode >= 0x8 && (!fin || length > 125)) return closeWith(1002)
                if ((b0 and 0x70) != 0) return closeWith(1002) // no extensions were agreed
                val payload = readExactly(input, length.toInt())
                when (opcode) {
                    0x1, 0x0 -> {
                        if (opcode == 0x1) {
                            message.reset()
                            inText = true
                        } else if (!inText) return closeWith(1002)
                        message.write(payload)
                        if (message.size() > LanServer.MAX_FRAME_BYTES) return closeWith(1009)
                        if (fin) {
                            inText = false
                            events("message", id, message.toString(Charsets.UTF_8.name()))
                        }
                    }
                    0x8 -> return closeWith(1000)
                    0x9 -> sendFrame(0xA, payload)
                    else -> Unit
                }
            }
        }

        fun sendText(text: String) = sendFrame(0x1, text.toByteArray(Charsets.UTF_8))

        /** One masked frame (a client must mask). */
        @Synchronized
        fun sendFrame(opcode: Int, payload: ByteArray) {
            val out = output ?: return
            if (!open) return
            try {
                val frame = ByteArrayOutputStream()
                frame.write(0x80 or opcode)
                when {
                    payload.size < 126 -> frame.write(0x80 or payload.size)
                    payload.size < 65536 -> {
                        frame.write(0x80 or 126)
                        frame.write(payload.size shr 8)
                        frame.write(payload.size and 0xFF)
                    }
                    else -> {
                        frame.write(0x80 or 127)
                        for (shift in 56 downTo 0 step 8) frame.write(((payload.size.toLong() shr shift) and 0xFF).toInt())
                    }
                }
                val mask = ByteArray(4).also { random.nextBytes(it) }
                frame.write(mask)
                for (i in payload.indices) frame.write(payload[i].toInt() xor mask[i % 4].toInt())
                out.write(frame.toByteArray())
                out.flush()
            } catch (_: IOException) {
                shut()
            }
        }

        fun closeWith(code: Int) {
            if (open) sendFrame(0x8, byteArrayOf((code shr 8).toByte(), (code and 0xFF).toByte()))
            shut()
        }

        @Synchronized
        private fun shut() {
            closed = true
            open = false
            runCatching { socket.close() }
        }
    }

    /** The answer's head, up to the blank line (at most 16 KiB). Only the last four bytes are
     *  kept to spot the end, so a long head costs one pass, not a copy per byte. */
    private fun readHead(input: InputStream): String? {
        val head = ByteArrayOutputStream()
        var last4 = 0
        while (head.size() < 16 * 1024) {
            val b = input.read()
            if (b < 0) return null
            head.write(b)
            last4 = (last4 shl 8) or b
            if (head.size() >= 4 && last4 == END_OF_HEAD) return String(head.toByteArray(), Charsets.ISO_8859_1)
        }
        return null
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

    companion object {
        const val CONNECT_TIMEOUT_MS = 6_000
        const val HANDSHAKE_TIMEOUT_MS = 6_000
        const val IDLE_TIMEOUT_MS = 120_000
        const val KEEPALIVE_MS = 20_000L
        private const val WS_GUID = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11"
        private const val END_OF_HEAD = 0x0D0A0D0A // "\r\n\r\n"
        private val random = SecureRandom()

        /**
         * Only an address on a private network: the bridge must not become a way for a page to
         * reach anything on the internet, or this device's own services. IPv4 literals in 10/8,
         * 172.16/12 and 192.168/16, written as plain digits (so nothing is ever looked up by
         * name); loopback (127/8) only when `allowLoopback` (debug builds).
         */
        fun validHost(host: String, allowLoopback: Boolean = false): Boolean {
            val parts = host.split('.')
            if (parts.size != 4) return false
            val n = parts.map { p -> p.takeIf { it.length in 1..3 && it.all { c -> c in '0'..'9' } }?.toInt()?.takeIf { it in 0..255 } ?: return false }
            return n[0] == 10 || (n[0] == 172 && n[1] in 16..31) || (n[0] == 192 && n[1] == 168) || (allowLoopback && n[0] == 127)
        }
    }
}
