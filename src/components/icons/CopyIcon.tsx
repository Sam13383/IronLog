import { Path, Rect } from 'react-native-svg';

import { IconBase } from './IconBase';
import { ICON_DEFAULT_COLOR } from './defaults';
import type { IconComponent } from './types';

export const CopyIcon: IconComponent = ({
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
    <Rect x={8.4} y={8.4} width={11.8} height={11.8} rx={2.4} />
    <Path d="M5.6 15.6 H5 A1.8 1.8 0 0 1 3.2 13.8 V5 A1.8 1.8 0 0 1 5 3.2 H13.8 A1.8 1.8 0 0 1 15.6 5 V5.6" />
  </IconBase>
);
