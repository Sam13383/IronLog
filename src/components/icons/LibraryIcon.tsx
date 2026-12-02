import { Path, Rect } from 'react-native-svg';

import { IconBase } from './IconBase';
import { ICON_DEFAULT_COLOR } from './defaults';
import type { IconComponent } from './types';

export const LibraryIcon: IconComponent = ({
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
    <Rect x={3.9} y={4.2} width={3.3} height={15.6} rx={1} />
    <Rect x={8.3} y={4.2} width={3.3} height={15.6} rx={1} />
    <Path d="M14.5 5.31 L17.5 4.5 L20.6 18.69 L17.6 19.5 Z" />
  </IconBase>
);
