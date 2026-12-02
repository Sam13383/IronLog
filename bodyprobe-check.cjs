const fs = require('fs');
const path = require('path');

const file = process.argv[2];
const src = fs.readFileSync(file, 'utf8');

const markers = [
  'react-native-body-highlighter/dist/index.js',
  'react-native-body-highlighter/dist/assets/bodyFront.js',
  'react-native-body-highlighter/dist/assets/bodyBack.js',
  'react-native-body-highlighter/dist/assets/bodyFemaleFront.js',
  'react-native-body-highlighter/dist/assets/bodyFemaleBack.js',
  'react-native-body-highlighter/dist/components/SvgMaleWrapper.js',
  'react-native-body-highlighter/dist/components/SvgFemaleWrapper.js',
];

console.log('FILE=' + path.basename(file) + ' BYTES=' + src.length);
for (const m of markers) {
  const hit = src.includes(m);
  console.log('  ' + (hit ? 'FOUND   ' : 'MISSING ') + m);
}
// A couple of distinctive runtime tokens from the library.
console.log('  has male-body-front label: ' + src.includes('male-body-front'));
console.log('  has "tibialis" slug:       ' + src.includes('tibialis'));
console.log('  has "upper-back" slug:     ' + src.includes('upper-back'));
