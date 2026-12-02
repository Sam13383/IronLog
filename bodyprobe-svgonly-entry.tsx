import * as React from 'react';
import { View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

/** CONTROL: imports only react-native-svg (a pre-existing dependency), NOT the library. */
export default function SvgOnlyProbe(): React.JSX.Element {
  return (
    <View>
      <Svg viewBox="0 0 10 10" width={10} height={10}>
        <Path d="M 0 0 L 10 10" stroke="#000" />
      </Svg>
    </View>
  );
}
