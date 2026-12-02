import { Circle, Path, Rect } from 'react-native-svg';

import { IconBase } from './IconBase';
import { ICON_DEFAULT_COLOR } from './defaults';
import type { IconComponent } from './types';

export const CalendarIcon: IconComponent = ({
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
    <Rect x={3.5} y={5.5} width={17} height={15} rx={2.6} />
    <Path d="M8 3.2 V6.6" />
    <Path d="M16 3.2 V6.6" />
    <Path d="M3.5 10.2 H20.5" />
    <Circle cx={8.6} cy={14.4} r={1.1} fill={color} stroke="none" />
    <Circle cx={15.4} cy={14.4} r={1.1} fill={color} stroke="none" />
    <Circle cx={8.6} cy={17.8} r={1.1} fill={color} stroke="none" />
    <Circle cx={15.4} cy={17.8} r={1.1} fill={color} stroke="none" />
  </IconBase>
);
