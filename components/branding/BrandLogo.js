import { Image, Platform } from 'react-native';
import brand from '../../constants/brand.json';

const sources = {
  horizontal: {
    dark: require('../../assets/branding/lautverbunden/logo-horizontal-dark.png'),
    light: require('../../assets/branding/lautverbunden/logo-horizontal-light.png'),
  },
  monochrome: {
    dark: require('../../assets/branding/lautverbunden/logo-white.png'),
    light: require('../../assets/branding/lautverbunden/logo-black.png'),
  },
  mark: require('../../assets/branding/lautverbunden/logo-mark.png'),
};

const BrandLogo = ({ variant = 'horizontal', theme = 'dark', width, height, style }) => {
  const resolvedHeight = height ?? (Platform.OS === 'web' ? 42 : 34);
  const aspectRatio = variant === 'mark' ? 598 / 480 : 2115 / 480;
  const resolvedWidth = width ?? Math.round(resolvedHeight * aspectRatio);
  const source = variant === 'mark' ? sources.mark : sources[variant][theme];

  return (
    <Image
      accessibilityLabel={`${brand.name} Logo`}
      accessibilityRole="image"
      accessibilityIgnoresInvertColors
      source={source}
      resizeMode="contain"
      style={[{ width: resolvedWidth, height: resolvedHeight, maxWidth: '100%' }, style]}
    />
  );
};

export default BrandLogo;
