package app.ourjong

import android.content.res.Configuration
import android.os.Build
import android.os.Bundle
import android.view.WindowManager
import android.widget.FrameLayout
import androidx.activity.ComponentActivity
import androidx.activity.OnBackPressedCallback
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat

/**
 * SlothLynx (formerly Ourjong): the web game (apps/client) carried inside the APK and shown full
 * screen. The page itself lives in Table, for as long as the app runs, so this window can close
 * and open again (or hand the page to the bubble) without ending a game.
 *
 * Permissions: INTERNET, for Play Together (the online room socket, the Wi-Fi table's small
 * server and joining another tablet's table), and POST_NOTIFICATIONS, asked for only when a game
 * is put in a bubble (Bubbles.kt).
 */
class MainActivity : ComponentActivity(), TableHost {

    override val activity: ComponentActivity get() = this
    override lateinit var frame: FrameLayout
        private set
    override var safeArea = floatArrayOf(0f, 0f, 0f, 0f)
        private set

    private var night = false

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        Table.init(this)
        night = Table.isNight()
        val ground = Table.roomColour(Table.room)
        window.decorView.setBackgroundColor(ground)
        // A game in progress keeps the screen on.
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        // Full screen, edge to edge: the system bars hide (a swipe from the edge shows them for a
        // moment) and the page's own felt runs right up to the screen's edges, camera cut-out
        // included. The page keeps its buttons and text clear of the cut-out itself, using the
        // safe-area sizes this window hands it as CSS variables (Table.pushSafeArea).
        frame = FrameLayout(this).apply { setBackgroundColor(ground) }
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
            if (Table.isIn(this)) Table.pushSafeArea()
            insets
        }
        hideSystemBars()
        Table.attach(this)

        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                // At the first page, Back sends the app to the background instead of closing it:
                // a table in progress stays as it is, and the other players aren't left waiting.
                if (!Table.goBack()) moveTaskToBack(true)
            }
        })
    }

    override fun onConfigurationChanged(newConfig: Configuration) {
        super.onConfigurationChanged(newConfig)
        val nowNight = (newConfig.uiMode and Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES
        if (nowNight != night) {
            night = nowNight
            Table.nightChanged()
        }
    }

    /** Paints the window behind the page and sets the bar icons for a theme. UI thread only. */
    override fun showRoom(theme: String) {
        val colour = Table.roomColour(theme)
        window.decorView.setBackgroundColor(colour)
        if (::frame.isInitialized) frame.setBackgroundColor(colour)
        WindowInsetsControllerCompat(window, window.decorView).apply {
            // Dark icons on White, light icons on the felt and OLED black (when a swipe shows the bars).
            isAppearanceLightStatusBars = theme == "white"
            isAppearanceLightNavigationBars = theme == "white"
        }
    }

    override fun onResume() {
        super.onResume()
        // Back from the bubble (or anywhere): the page comes back to the full screen.
        Table.attach(this)
        hideSystemBars()
    }

    private fun hideSystemBars() {
        WindowInsetsControllerCompat(window, window.decorView).apply {
            systemBarsBehavior = WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
            hide(WindowInsetsCompat.Type.systemBars())
        }
    }

    override fun onDestroy() {
        // The page stays (Table keeps it): the next window takes it, with any game still on.
        Table.detach(this)
        super.onDestroy()
    }
}
