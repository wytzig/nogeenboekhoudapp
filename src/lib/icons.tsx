export function Icon({ name = 'grid', size = 20 }: { name?: string; size?: number }) {
  const paths: Record<string, string> = {
    grid: 'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z',
    wallet: 'M20 7H5a2 2 0 0 1 0-4h13v4 M4 7v13h17V7 M16 12h5v4h-5z',
    arrows: 'M3 7h17l-4-4 M21 17H4l4 4 M20 7l-4 4 M4 17l4-4',
    chart: 'M3 3v18h18 M6 15l5-5 4 3 6-8', sun: 'M12 3v2 M12 19v2 M3 12h2 M19 12h2 M5 5l2 2 M17 17l2 2 M5 19l2-2 M17 7l2-2 M16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0',
    diamond: 'M3 8l4-5h10l4 5-9 13z M3 8h18 M7 3l5 18 5-18',
    file: 'M5 3h9l5 5v13H5z M14 3v6h5 M8 13h8 M8 17h6',
    folder: 'M3 5h7l2 3h9v12H3z', shield: 'M12 3l8 3v6c0 5-8 9-8 9s-8-4-8-9V6z M8 12l3 3 5-6',
    bolt: 'M13 2L4 14h7l-1 8 10-13h-8z', bag: 'M5 7h14l2 14H3z M8 8V6a4 4 0 0 1 8 0v2',
    search: 'M16 10a6 6 0 1 1-12 0 6 6 0 0 1 12 0 M15 15l6 6',
    down: 'M6 9l6 6 6-6', up: 'M6 15l6-6 6 6', right: 'M9 6l6 6-6 6', plus: 'M12 5v14 M5 12h14', arrow: 'M5 12h14 M14 7l5 5-5 5',
    settings: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8 M9 3h6l1 4 4 1v7l-4 1-1 5H9l-1-5-4-1V8l4-1z',
    check: 'M5 12l4 4L19 6', bell: 'M5 17h14l-2-4V8a5 5 0 0 0-10 0v5z M10 21h4',
    close: 'M6 6l12 12 M6 18L18 6', download: 'M12 3v12 M7 10l5 5 5-5 M4 16v5h16v-5',
    refresh: 'M20 12a8 8 0 1 1-2.34-5.66 M20 4v5h-5',
  }
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={paths[name] || paths.file} /></svg>
}
