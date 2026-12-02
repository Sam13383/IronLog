import { Circle, Path, Rect } from 'react-native-svg';

import { IconBase } from './IconBase';
import { ICON_DEFAULT_COLOR } from './defaults';
import type { IconComponent } from './types';

export const ScaleIcon: IconComponent = ({
  size = 24,
  color = ICON_DEFAULT_COLOR,
  strokeWidth = 1.8,
  accessibilityLabel,
}) => (
  <IconBase
    size={size}
    color={color}
    strokeWidth={strokeWidth}
    accessibilityLabel={accessibilityLabel}
  >
    <Rect x={3.8} y={3.8} width={16.4} height={16.4} rx={2.8} />
    <Path d="M6.36 11.75 A6 6 0 0 1 17.64 11.75" />
    <Path d="M12 13.8 L14.47 10.28" />
    <Circle cx={12} cy={13.8} r={1} fill={color} stroke="none" />
  </IconBase>
);
