import * as React from 'react';
import { Text, View } from 'react-native';

import Body from 'react-native-body-highlighter';
import type { ExtendedBodyPart } from 'react-native-body-highlighter';

/**
 * THROWAWAY Metro resolution probe. Consumed only by
 * `npx expo export --dump-sourcemap` into a temp output dir, then deleted.
 * It does not live under `app/` or `src/`.
 */
const data: readonly ExtendedBodyPart[] = [
  { slug: 'chest', intensity: 1 },
  { slug: 'abs', intensity: 2 },
  { slug: 'quadriceps', color: '#ff0000' },
];

export default function BodyProbe(): React.JSX.Element {
  return (
    <View>
      <Text>body highlighter metro probe</Text>
      <Body data={data} side="front" gender="male" scale={1} colors={['#111111', '#222222']} />
    </View>
  );
}
