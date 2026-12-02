export interface IconProps {
  size?: number; // default 24
  color?: string; // default ICON_DEFAULT_COLOR (darkTheme.colors.text)
  strokeWidth?: number; // default 1.8
  /** Optional accessible label. When omitted the icon is decorative (accessible={false}). */
  accessibilityLabel?: string;
}
export type IconComponent = (props: IconProps) => React.ReactElement;
