import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { ThemeSelector } from './ThemeSelector';
import { useThemeStore } from '@/store/themeStore';
import { COLOR_THEMES } from '@/lib/themes';

describe('ThemeSelector', () => {
  beforeEach(() => {
    useThemeStore.setState({
      colorTheme: 'default',
      darkMode: false,
      themeMode: 'light',
      sunlightMode: false,
      previousTheme: undefined,
      previousDarkMode: undefined,
      previousThemeMode: undefined,
    });
  });

  it('switches between the 3 calibrated field presets and exposes all 12 palettes in the collapsible drawer', () => {
    render(<ThemeSelector />);

    fireEvent.click(screen.getByRole('button', { name: 'Choose color theme' }));

    expect(screen.getByRole('button', { name: /Light Precision/i })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: /Dark Control/i })).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByRole('button', { name: /Outdoor Sunlight/i })).toHaveAttribute('aria-pressed', 'false');

    fireEvent.click(screen.getByRole('button', { name: /Dark Control/i }));
    expect(useThemeStore.getState().darkMode).toBe(true);
    expect(useThemeStore.getState().colorTheme).toBe('default');
    expect(useThemeStore.getState().sunlightMode).toBe(false);

    fireEvent.click(screen.getByRole('button', { name: /Outdoor Sunlight/i }));
    expect(useThemeStore.getState().sunlightMode).toBe(true);
    expect(useThemeStore.getState().colorTheme).toBe('outdoor-contrast');
    expect(useThemeStore.getState().darkMode).toBe(false);

    fireEvent.click(screen.getByRole('button', { name: /Light Precision/i }));
    expect(useThemeStore.getState().sunlightMode).toBe(false);
    expect(useThemeStore.getState().darkMode).toBe(false);
    expect(useThemeStore.getState().colorTheme).toBe('default');

    // Expand collapsible palette drawer and verify all 12 registered palettes render.
    fireEvent.click(screen.getByText(`More color palettes (${COLOR_THEMES.length})`));
    for (const theme of COLOR_THEMES) {
      expect(screen.getByRole('button', { name: theme.name })).toBeInTheDocument();
    }
  });
});
