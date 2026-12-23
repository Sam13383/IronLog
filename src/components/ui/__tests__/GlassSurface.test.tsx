/// <reference types="jest" />

import * as React from 'react';
import { Platform, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';

import { darkTheme, lightTheme } from '@/theme/tokens';

import { GlassGroup, type GlassGroupProps } from '../GlassGroup';
import { GlassSurface, type GlassSurfaceProps } from '../GlassSurface';

const mockIsLiquidGlassAvailable = jest.fn<boolean, []>(() => false);
const mockIsGlassEffectAPIAvailable = jest.fn<boolean, []>(() => false);
const mockUseReduceTransparency = jest.fn<boolean, []>(() => false);
let mockTheme = darkTheme;

const MockGlassView = jest.fn((props: Record<string, unknown>) =>
  React.createElement('GlassView', props),
);
const MockGlassContainer = jest.fn((props: Record<string, unknown>) =>
  React.createElement('GlassContainer', props),
);
const MockBlurView = jest.fn((props: Record<string, unknown>) =>
  React.createElement('BlurView', props),
);

jest.mock('expo-glass-effect', () => ({
  GlassView: (props: Record<string, unknown>) => MockGlassView(props),
  GlassContainer: (props: Record<string, unknown>) => MockGlassContainer(props),
  isLiquidGlassAvailable: () => mockIsLiquidGlassAvailable(),
  isGlassEffectAPIAvailable: () => mockIsGlassEffectAPIAvailable(),
}));

jest.mock('expo-blur', () => ({
  BlurView: (props: Record<string, unknown>) => MockBlurView(props),
}));

jest.mock('@/theme', () => ({
  useTheme: () => mockTheme,
}));

jest.mock('../useReduceTransparency', () => ({
  useReduceTransparency: () => mockUseReduceTransparency(),
}));

type ElementWithProps = React.ReactElement<Record<string, unknown>>;

function renderSurface(props: GlassSurfaceProps): ElementWithProps {
  const renderFn = (GlassSurface as unknown as { type: (p: GlassSurfaceProps) => ElementWithProps }).type;
  return renderFn(props);
}

function renderGroup(props: GlassGroupProps): ElementWithProps {
  const renderFn = (GlassGroup as unknown as { type: (p: GlassGroupProps) => ElementWithProps }).type;
  return renderFn(props);
}

function setPlatformOS(os: 'ios' | 'android' | 'web') {
  Object.defineProperty(Platform, 'OS', {
    configurable: true,
    get: () => os,
  });
}

describe('GlassSurface', () => {
  const originalOS = Platform.OS;

  beforeEach(() => {
    jest.clearAllMocks();
    mockTheme = darkTheme;
    mockUseReduceTransparency.mockReturnValue(false);
    mockIsLiquidGlassAvailable.mockReturnValue(false);
    mockIsGlassEffectAPIAvailable.mockReturnValue(false);
    setPlatformOS('ios');
  });

  afterAll(() => {
    setPlatformOS(originalOS as 'ios' | 'android' | 'web');
  });

  it('renders native GlassView on iOS 26+ when both capability checks pass', () => {
    mockIsLiquidGlassAvailable.mockReturnValue(true);
    mockIsGlassEffectAPIAvailable.mockReturnValue(true);

    const element = renderSurface({
      styleVariant: 'clear',
      tintColor: darkTheme.colors.accent,
      interactive: true,
      borderRadius: 18,
      children: React.createElement(Text, null, 'Add'),
    });

    // Invoke the mocked GlassView element type to verify props passed through
    expect(element.props.glassEffectStyle).toBe('clear');
    expect(element.props.tintColor).toBe(darkTheme.colors.accent);
    expect(element.props.isInteractive).toBe(true);
    expect(element.props.colorScheme).toBe('dark');
    const flatStyle = StyleSheet.flatten(element.props.style as StyleProp<ViewStyle>);
    expect(flatStyle?.borderRadius).toBe(18);
    expect(flatStyle?.overflow).toBe('hidden');
  });

  it('defaults interactive to false and styleVariant to regular on native GlassView', () => {
    mockIsLiquidGlassAvailable.mockReturnValue(true);
    mockIsGlassEffectAPIAvailable.mockReturnValue(true);
    mockTheme = lightTheme;

    const element = renderSurface({
      children: React.createElement(Text, null, 'Bar'),
    });

    expect(element.props.glassEffectStyle).toBe('regular');
    expect(element.props.isInteractive).toBe(false);
    expect(element.props.colorScheme).toBe('light');
  });

  it('falls back to BlurView when iOS native glass is unavailable', () => {
    mockIsLiquidGlassAvailable.mockReturnValue(false);
    mockIsGlassEffectAPIAvailable.mockReturnValue(true);

    const element = renderSurface({
      borderRadius: 14,
      elevated: true,
      children: React.createElement(Text, null, 'Fallback'),
    });

    expect(element.type).toBe(View);
    const children = React.Children.toArray(element.props.children as React.ReactNode) as ElementWithProps[];
    expect(children[0].props.tint).toBe('dark');
    expect(children[0].props.intensity).toBe(55);
  });

  it('falls back to BlurView on non-iOS platforms even if capability mocks return true', () => {
    setPlatformOS('web');
    mockIsLiquidGlassAvailable.mockReturnValue(true);
    mockIsGlassEffectAPIAvailable.mockReturnValue(true);

    const element = renderSurface({
      styleVariant: 'clear',
      children: React.createElement(Text, null, 'Web'),
    });

    expect(element.type).toBe(View);
    const children = React.Children.toArray(element.props.children as React.ReactNode) as ElementWithProps[];
    expect(children[0].props.intensity).toBe(28);
  });

  it('renders an opaque elevated View when Reduce Transparency is enabled', () => {
    mockIsLiquidGlassAvailable.mockReturnValue(true);
    mockIsGlassEffectAPIAvailable.mockReturnValue(true);
    mockUseReduceTransparency.mockReturnValue(true);

    const element = renderSurface({
      elevated: true,
      borderRadius: 24,
      children: React.createElement(Text, null, 'Accessible'),
    });

    expect(element.type).toBe(View);
    const flatStyle = StyleSheet.flatten(element.props.style as StyleProp<ViewStyle>);
    expect(flatStyle?.backgroundColor).toBe(darkTheme.colors.surfaceElevated);
    expect(flatStyle?.borderRadius).toBe(24);
  });

  it('renders an opaque View when styleVariant is none', () => {
    mockIsLiquidGlassAvailable.mockReturnValue(true);
    mockIsGlassEffectAPIAvailable.mockReturnValue(true);

    const element = renderSurface({
      styleVariant: 'none',
      tintColor: darkTheme.colors.accent,
      children: React.createElement(Text, null, 'Solid'),
    });

    expect(element.type).toBe(View);
    const flatStyle = StyleSheet.flatten(element.props.style as StyleProp<ViewStyle>);
    expect(flatStyle?.backgroundColor).toBe(darkTheme.colors.accent);
  });
});

describe('GlassGroup', () => {
  const originalOS = Platform.OS;

  beforeEach(() => {
    jest.clearAllMocks();
    mockUseReduceTransparency.mockReturnValue(false);
    mockIsLiquidGlassAvailable.mockReturnValue(false);
    mockIsGlassEffectAPIAvailable.mockReturnValue(false);
    setPlatformOS('ios');
  });

  afterAll(() => {
    setPlatformOS(originalOS as 'ios' | 'android' | 'web');
  });

  it('renders native GlassContainer with spacing on iOS 26+', () => {
    mockIsLiquidGlassAvailable.mockReturnValue(true);
    mockIsGlassEffectAPIAvailable.mockReturnValue(true);

    const element = renderGroup({
      spacing: 12,
      children: React.createElement(Text, null, 'Group'),
    });

    expect(element.type).not.toBe(View);
    expect(element.props.spacing).toBe(12);
  });

  it('falls back to View when glass is unavailable or Reduce Transparency is enabled', () => {
    mockIsLiquidGlassAvailable.mockReturnValue(true);
    mockIsGlassEffectAPIAvailable.mockReturnValue(true);
    mockUseReduceTransparency.mockReturnValue(true);

    const reduced = renderGroup({
      spacing: 10,
      children: React.createElement(Text, null, 'Reduced'),
    });
    expect(reduced.type).toBe(View);

    mockUseReduceTransparency.mockReturnValue(false);
    mockIsGlassEffectAPIAvailable.mockReturnValue(false);
    const unavailable = renderGroup({
      spacing: 10,
      children: React.createElement(Text, null, 'Fallback'),
    });
    expect(unavailable.type).toBe(View);
  });
});
