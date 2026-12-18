package app.ourjong

import android.os.Bundle
import android.widget.FrameLayout
import androidx.activity.ComponentActivity

/**
 * The table in a bubble, over whatever else is on screen. It shows the very same page as the full
 * screen (Table), so the game is the one already in progress; collapsing the bubble or opening the
 * app hands the page back.
 */
class BubbleActivity : ComponentActivity(), TableHost {

    override val activity: ComponentActivity get() = this
    override lateinit var frame: FrameLayout
        private set
    // The bubble's window has no cut-out or bars inside it.
    override val safeArea = floatArrayOf(0f, 0f, 0f, 0f)

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        Table.init(this)
        frame = FrameLayout(this).apply { setBackgroundColor(Table.roomColour(Table.room)) }
        setContentView(frame)
    }

    override fun onResume() {
        super.onResume()
        // Expanded: the page comes here.
        Table.attach(this)
    }

    override fun showRoom(theme: String) {
        val colour = Table.roomColour(theme)
        window.decorView.setBackgroundColor(colour)
        if (::frame.isInitialized) frame.setBackgroundColor(colour)
    }

    override fun onDestroy() {
        Table.detach(this)
        super.onDestroy()
    }
}
