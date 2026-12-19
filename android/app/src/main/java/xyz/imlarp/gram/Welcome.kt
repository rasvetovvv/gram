package xyz.imlarp.gram

import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.animateDpAsState
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.pager.HorizontalPager
import androidx.compose.foundation.pager.rememberPagerState
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import kotlin.math.abs

private data class WelcomePage(val title: Int, val description: Int, val color: Color)

private val pages = listOf(
    WelcomePage(R.string.intro_welcome, R.string.intro_welcome_text, Color(0xFFA294FF)),
    WelcomePage(R.string.intro_chats, R.string.intro_chats_text, Color(0xFF82CFFF)),
    WelcomePage(R.string.intro_channels, R.string.intro_channels_text, Color(0xFF84DDD0)),
    WelcomePage(R.string.intro_feed, R.string.intro_feed_text, Color(0xFFC5AEFF)),
    WelcomePage(R.string.intro_gifts, R.string.intro_gifts_text, Color(0xFFFFBB62)),
)

@Composable
fun Welcome(onContinue: () -> Unit) {
    val pager = rememberPagerState(pageCount = { pages.size })
    val progress = stringResource(R.string.intro_page, pager.currentPage + 1, pages.size)

    Column(Modifier.fillMaxSize(), horizontalAlignment = Alignment.CenterHorizontally) {
        HorizontalPager(state = pager, modifier = Modifier.weight(1f).widthIn(max = 540.dp).fillMaxWidth()) { index ->
            val page = pages[index]
            Column(
                modifier = Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(horizontal = 28.dp, vertical = 24.dp),
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.Center,
            ) {
                Box(Modifier.graphicsLayer {
                    val offset = index - pager.currentPage - pager.currentPageOffsetFraction
                    val distance = abs(offset).coerceIn(0f, 1f)
                    alpha = 1f - 0.3f * distance
                    scaleX = 1f - 0.09f * distance
                    scaleY = scaleX
                    translationX = -offset * 12.dp.toPx()
                }) { WelcomeArt(index, page.color) }
                Spacer(Modifier.height(28.dp))
                Text(
                    stringResource(page.title), style = MaterialTheme.typography.headlineMedium,
                    fontWeight = FontWeight.Bold, textAlign = TextAlign.Center,
                )
                Spacer(Modifier.height(9.dp))
                Text(
                    stringResource(page.description), modifier = Modifier.widthIn(max = 270.dp),
                    style = MaterialTheme.typography.bodyLarge, textAlign = TextAlign.Center,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
        }
        Row(
            modifier = Modifier.clearAndSetSemantics { contentDescription = progress },
            horizontalArrangement = Arrangement.spacedBy(6.dp), verticalAlignment = Alignment.CenterVertically,
        ) {
            pages.indices.forEach { index ->
                val active = pager.currentPage == index
                val length by animateDpAsState(if (active) 20.dp else 6.dp, tween(180), label = "pageLength")
                val tint by animateColorAsState(if (active) pages[index].color else Color(0xFF474450), tween(180), label = "pageTint")
                Box(Modifier.width(length).height(6.dp).background(tint, CircleShape))
            }
        }
        Button(
            onClick = onContinue,
            modifier = Modifier.widthIn(max = 480.dp).fillMaxWidth().padding(horizontal = 20.dp, vertical = 24.dp).height(54.dp),
            shape = RoundedCornerShape(14.dp),
            colors = ButtonDefaults.buttonColors(containerColor = Color(0xFFF0ECFF), contentColor = Color(0xFF20183B)),
        ) {
            Text(stringResource(R.string.continue_to_gram), fontWeight = FontWeight.SemiBold)
        }
    }
}

@Composable
private fun WelcomeArt(page: Int, color: Color) {
    Canvas(Modifier.size(148.dp)) {
        val unit = size.width / 148f
        fun p(x: Float, y: Float) = Offset(x * unit, y * unit)
        fun box(x: Float, y: Float, width: Float, height: Float, radius: Float, tint: Color, outline: Boolean = false) {
            drawRoundRect(
                color = tint, topLeft = p(x, y), size = Size(width * unit, height * unit),
                cornerRadius = CornerRadius(radius * unit), style = if (outline) Stroke(3 * unit) else androidx.compose.ui.graphics.drawscope.Fill,
            )
        }
        fun line(x: Float, y: Float, toX: Float, toY: Float, tint: Color = color) {
            drawLine(tint, p(x, y), p(toX, toY), strokeWidth = 3 * unit, cap = StrokeCap.Round)
        }
        drawCircle(Brush.radialGradient(listOf(color.copy(alpha = 0.19f), Color.Transparent), center, size.width / 2), size.width / 2)
        box(17f, 17f, 114f, 114f, 34f, color.copy(alpha = 0.14f))

        when (page) {
            0 -> {
                val emblem = Path().apply {
                    moveTo(74 * unit, 42 * unit)
                    lineTo(102 * unit, 58 * unit)
                    lineTo(102 * unit, 90 * unit)
                    lineTo(74 * unit, 106 * unit)
                    lineTo(46 * unit, 90 * unit)
                    lineTo(46 * unit, 58 * unit)
                    close()
                }
                drawPath(emblem, color, style = Stroke(3.5f * unit))
                line(62f, 66f, 74f, 59f)
                line(74f, 59f, 86f, 66f)
                line(62f, 66f, 62f, 82f)
                line(62f, 82f, 74f, 89f)
                line(74f, 89f, 86f, 82f)
                line(86f, 82f, 86f, 74f)
                line(86f, 74f, 75f, 74f)
            }
            1 -> {
                box(33f, 44f, 61f, 34f, 12f, color, outline = true)
                box(56f, 84f, 59f, 25f, 11f, color.copy(alpha = 0.36f))
                (0..2).forEach { drawCircle(color, 2.6f * unit, p(51f + it * 12f, 61f)) }
            }
            2 -> {
                line(48f, 68f, 66f, 68f)
                line(48f, 83f, 66f, 83f)
                line(48f, 68f, 48f, 83f)
                line(66f, 68f, 89f, 56f)
                line(66f, 83f, 89f, 95f)
                line(89f, 56f, 89f, 95f)
                line(55f, 84f, 61f, 101f)
                line(101f, 67f, 108f, 61f)
                line(103f, 76f, 113f, 76f)
                line(101f, 85f, 108f, 91f)
            }
            3 -> {
                box(45f, 39f, 58f, 72f, 11f, color, outline = true)
                drawCircle(color, 5 * unit, p(59f, 54f))
                line(71f, 54f, 90f, 54f)
                box(55f, 66f, 38f, 22f, 5f, color.copy(alpha = 0.40f))
                line(56f, 98f, 81f, 98f)
            }
            else -> {
                box(47f, 63f, 54f, 42f, 7f, color, outline = true)
                box(41f, 57f, 66f, 14f, 4f, color, outline = true)
                line(74f, 57f, 74f, 104f)
                drawOval(color, p(57f, 42f), Size(17 * unit, 14 * unit), style = Stroke(3 * unit))
                drawOval(color, p(74f, 42f), Size(17 * unit, 14 * unit), style = Stroke(3 * unit))
            }
        }
    }
}
