package xyz.imlarp.gram

import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.Typography
import androidx.compose.material3.darkColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.text.ExperimentalTextApi
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.Font
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontVariation
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

internal val GramLine = Color(0xFF29292F)
internal val GramRaised = Color(0xFF1B1B20)
internal val GramSelection = Color(0xFF28233F)
internal val GramStars = Color(0xFFFFAD32)
internal val GramLink = Color(0xFF56C9FF)
internal val GramChatCanvas = Color(0xFF080B0D)
internal val GramChatIncoming = Color(0xFF151C20)
internal val GramChatOutgoing = Color(0xFF12343D)

internal val gramColors = darkColorScheme(
    primary = Color(0xFFA294FF), onPrimary = Color(0xFF20183B),
    background = Color(0xFF09090B), surface = Color(0xFF151519),
    surfaceVariant = GramRaised, outlineVariant = GramLine,
    onSurface = Color(0xFFF7F7FA), onSurfaceVariant = Color(0xFFA4A5AF),
    outline = Color(0xFF777382), error = Color(0xFFFF8795),
)

@OptIn(ExperimentalTextApi::class)
private fun rubik(weight: FontWeight) =
    Font(R.font.rubik, weight = weight, variationSettings = FontVariation.Settings(FontVariation.weight(weight.weight)))

private val gramFont = FontFamily(rubik(FontWeight.Normal), rubik(FontWeight.Medium), rubik(FontWeight.SemiBold), rubik(FontWeight.Bold))

private fun type(size: Int, line: Int, weight: FontWeight = FontWeight.Normal) =
    TextStyle(fontSize = size.sp, lineHeight = line.sp, fontFamily = gramFont, fontWeight = weight)

internal val gramType = Typography(
    headlineLarge = type(36, 40, FontWeight.Bold),
    headlineMedium = type(30, 35, FontWeight.Bold),
    headlineSmall = type(25, 31, FontWeight.Bold),
    titleLarge = type(20, 27, FontWeight.SemiBold),
    titleMedium = type(16, 22, FontWeight.SemiBold),
    titleSmall = type(14, 19, FontWeight.Medium),
    bodyLarge = type(16, 23),
    bodyMedium = type(14, 21),
    bodySmall = type(12, 17),
    labelLarge = type(14, 20, FontWeight.SemiBold),
    labelMedium = type(12, 16, FontWeight.Medium),
    labelSmall = type(10, 14, FontWeight.Medium),
)

@Composable
internal fun Modifier.screenEntrance(key: Any): Modifier {
    val progress = remember(key) { Animatable(0f) }
    LaunchedEffect(key) { progress.animateTo(1f, tween(180)) }
    return graphicsLayer {
        alpha = 0.6f + progress.value * 0.4f
        translationY = 5.dp.toPx() * (1f - progress.value)
    }
}

@Composable
internal fun GramAvatar(label: String, size: Dp = 42.dp, accent: Boolean = false) {
    val initial = label.trim().firstOrNull()?.uppercase() ?: "G"
    Box(Modifier.size(size).background(if (accent) GramSelection else GramRaised, CircleShape)
        .border(1.dp, GramLine, CircleShape), contentAlignment = Alignment.Center) {
        Text(initial, style = MaterialTheme.typography.titleMedium,
            color = if (accent) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurface)
    }
}
