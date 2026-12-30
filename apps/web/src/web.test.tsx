import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Doors } from '@/components/doors';
import { BottomNav, TopNav } from '@/components/site-nav';
import { day, toCents, usd } from '@/lib/format';
import { stageOf } from '@/lib/labels';

describe('money and dates', () => {
  it.each([
    ['1,250.50', 125_050],
    ['$40', 4_000],
    ['19.9', 1_990],
    ['0.07', 7],
    ['', null],
    ['12.345', null],
    ['-5', null],
    ['1e3', null],
  ])('reads %s', (text, cents) => expect(toCents(text)).toBe(cents));
  it('formats without shifting the day', () => {
    expect(usd(125_050)).toBe('$1,250.50');
    expect(day('2027-01-01')).toBe('Jan 1, 2027');
  });
});

describe('navigation bars', () => {
  it('shows both brand lines with the photo', () => {
    render(
      <>
        <TopNav />
        <BottomNav visitors={1234} />
      </>,
    );
    expect(screen.getByText('MEKONE, PROPERTY MANAGEMENT')).toBeInTheDocument();
    expect(screen.getByText('CLEAN RENTAL WORKFLOW')).toBeInTheDocument();
    expect(screen.getByLabelText('1,234 unique visitors')).toHaveTextContent('1,234');
    for (const image of screen.getAllByAltText('REZOSOCIO - LIFE STYLE'))
      expect(image).toHaveAttribute('src', '/mek.JPG');
  });
});

describe('doors', () => {
  it('marks one stage as current', () => {
    render(<Doors current={stageOf('READY_FOR_MOVE_IN')} />);
    const current = screen.getAllByRole('listitem').filter((li) => li.getAttribute('aria-current') === 'step');
    expect(current).toHaveLength(1);
    expect(within(current[0] as HTMLElement).getByText('Move in')).toBeInTheDocument();
  });
  it('has no open door once the lease is closed', () => {
    expect(stageOf('CLOSED')).toBe(4);
  });
});
