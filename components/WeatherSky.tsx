import React from 'react';
import { StyleSheet } from 'react-native';
import Svg, { Circle, Defs, Ellipse, G, LinearGradient, Path, RadialGradient, Stop } from 'react-native-svg';

// SMHI's two precipitation groups (showers and continuous precipitation)
// share the same order: rain, thunder, sleet, snow.
export function WeatherSky({ symbol, night }: { symbol: number; night: boolean }) {
  const id = React.useId().replace(/[^a-zA-Z0-9]/g, '');
  const fill = (name: string) => `url(#${id}${name})`;
  const kind = symbol >= 18 ? symbol - 10 : symbol;
  const sun = symbol <= 4;
  const rain = kind >= 8 && kind <= 14;
  const snow = kind >= 12;
  const fog = symbol === 7;
  const cloud = 'M32 89a19 19 0 1 1 4-37 27 27 0 0 1 52 2 18 18 0 0 1 21 9 13 13 0 0 1 0 26Z';

  return (
    <Svg style={StyleSheet.absoluteFill} width="100%" height="100%" viewBox="0 0 140 116">
      <Defs>
        <RadialGradient id={id + 'halo'}>
          <Stop stopColor={night ? '#C6B8FF' : '#FFF9D1'} stopOpacity={0.8} />
          <Stop offset="1" stopColor="#FFFFFF" stopOpacity={0} />
        </RadialGradient>
        <RadialGradient id={id + 'sun'} cx="36%" cy="24%" r="78%">
          <Stop stopColor="#FFFED0" />
          <Stop offset=".54" stopColor="#FFE66E" />
          <Stop offset="1" stopColor="#FFAB28" />
        </RadialGradient>
        <LinearGradient id={id + 'cloud'} x1="0%" y1="0%" x2="0%" y2="100%">
          <Stop stopColor="#FFFFFF" />
          <Stop offset=".46" stopColor={night ? '#E6E7FF' : '#F3FBFF'} />
          <Stop offset=".94" stopColor={night ? '#A79EE4' : '#A8D8FF'} />
          <Stop offset="1" stopColor={night ? '#C3BCFB' : '#C2E8FF'} />
        </LinearGradient>
        <RadialGradient id={id + 'light'}>
          <Stop stopColor="white" />
          <Stop offset="1" stopColor="white" stopOpacity={0} />
        </RadialGradient>
        <RadialGradient id={id + 'shade'}>
          <Stop stopColor="#0A2977" stopOpacity={0.38} />
          <Stop offset="1" stopColor="#0A2977" stopOpacity={0} />
        </RadialGradient>
      </Defs>
      {night && <G fill="white">
        <Path d="M25 25q0 6 6 6-6 0-6 6 0-6-6-6 6 0 6-6M119 20q0 4 4 4-4 0-4 4 0-4-4-4 4 0 4-4" />
        <Circle cx="48" cy="16" r="1.5" /><Circle cx="126" cy="54" r="1" />
      </G>}
      {sun && <G transform={symbol === 1 ? 'translate(70 58) scale(1.15)' : 'translate(88 46)'}>
        <Circle r="49" fill={fill('halo')} />
        <Circle r="40" fill="white" opacity={0.1} />
        {night
          ? <Path d="M-5-27A28 28 0 1 0 27 7 26 26 0 0 1-5-27" fill={fill('sun')} />
          : <Circle r="28" fill={fill('sun')} />}
      </G>}
      {symbol > 1 && <G transform={symbol === 2 ? 'translate(5 29) scale(.7)' : sun ? 'translate(0 6)' : 'translate(2 -12)'}>
        <Ellipse cx="65" cy="89" rx="63" ry="17" fill={fill('shade')} />
        {!sun && <Path d={cloud} fill={fill('cloud')} opacity={0.52} transform="translate(40 3) scale(.72)" />}
        <Path d={cloud} fill={fill('cloud')} />
        <Ellipse cx="29" cy="64" rx="15" ry="12" fill={fill('light')} />
        <Ellipse cx="69" cy="50" rx="20" ry="16" fill={fill('light')} />
        <Ellipse cx="102" cy="67" rx="17" ry="13" fill={fill('light')} />
      </G>}
      {rain && <Path d="M42 84l-5 10m23-8-7 14m47-16-5 10" stroke="#BCF2FF" strokeWidth="4" strokeLinecap="round" />}
      {kind === 11 && <Path d="M76 67h15L80 84h9l-23 25 6-19h-9Z" fill={fill('sun')} />}
      {snow && <G fill="white">
        <Circle cx="79" cy="89" r="3" /><Circle cx="67" cy="101" r="2" /><Circle cx="91" cy="103" r="2" />
        {!rain && <><Circle cx="41" cy="89" r="2" /><Circle cx="54" cy="96" r="3" /></>}
      </G>}
      {fog && <Path d="M20 74h77M44 84h71M28 94h50" stroke="white" strokeWidth="4" strokeLinecap="round" />}
    </Svg>
  );
}
