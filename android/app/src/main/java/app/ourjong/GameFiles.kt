package app.ourjong

import android.webkit.WebResourceResponse
import androidx.webkit.WebViewAssetLoader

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
