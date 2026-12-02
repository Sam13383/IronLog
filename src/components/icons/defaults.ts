/**
 * Fallback stroke colour for an icon rendered without a `color` prop.
 *
 * Every call site in the app passes an explicit themed colour, so this value is
 * never what a user actually sees — but it must still not be a bare hex literal,
 * because a decorative icon mounted without one would then be invisible in the
 * light theme. It mirrors `darkTheme.colors.text`, which is the colour the icon
 * set was drawn against.
 */
import { darkTheme } from '@/theme/tokens';

export const ICON_DEFAULT_COLOR: string = darkTheme.colors.text;
