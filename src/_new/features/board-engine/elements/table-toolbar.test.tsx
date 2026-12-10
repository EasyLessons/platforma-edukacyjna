import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import type { ExcalidrawImperativeAPI } from '@excalidraw/excalidraw/types';
import { TABLE_TOOLBAR_TOP_MIN_WIDTH, TableToolbar, tableToolbarPlacement } from './table-toolbar';

const api = {} as ExcalidrawImperativeAPI;
const selection = { tableId: 't1', cell: { row: 0, col: 1 } };

describe('tableToolbarPlacement', () => {
  it('na górze tylko gdy pasek mieści się obok panelu właściwości (306 + 480 + 16)', () => {
    expect(TABLE_TOOLBAR_TOP_MIN_WIDTH).toBe(802);
    expect(tableToolbarPlacement(TABLE_TOOLBAR_TOP_MIN_WIDTH)).toBe('top');
    expect(tableToolbarPlacement(1440)).toBe('top');
  });

  it('telefon w pionie (390) i laptop z panelem tablic (680) - na dole', () => {
    expect(tableToolbarPlacement(390)).toBe('bottom');
    expect(tableToolbarPlacement(680)).toBe('bottom');
    expect(tableToolbarPlacement(TABLE_TOOLBAR_TOP_MIN_WIDTH - 1)).toBe('bottom');
  });

  it('bez pomiaru (0) zostaje na górze', () => {
    expect(tableToolbarPlacement(0)).toBe('top');
  });
});

describe('TableToolbar', () => {
  it('na górze: rząd pod nagłówkiem z odstępem na panel właściwości', () => {
    render(<TableToolbar api={api} selection={selection} />);
    const bar = screen.getByTestId('table-toolbar');
    expect(bar).toHaveAttribute('data-placement', 'top');
    expect(bar.previousElementSibling).toHaveStyle({ minWidth: '306px' });
    expect(bar).toHaveTextContent('Tabela · 1:2');
  });

  it('na dole: sam pasek z limitem szerokości (do stosu statusów)', () => {
    render(<TableToolbar api={api} selection={selection} placement="bottom" maxWidth={246} />);
    const bar = screen.getByTestId('table-toolbar');
    expect(bar).toHaveAttribute('data-placement', 'bottom');
    expect(bar).toHaveStyle({ maxWidth: '246px' });
    expect(bar.previousElementSibling).toBeNull();
  });

  it('bez zaznaczonej tabeli nic nie renderuje', () => {
    const { container } = render(<TableToolbar api={api} selection={null} placement="bottom" />);
    expect(container).toBeEmptyDOMElement();
  });
});
