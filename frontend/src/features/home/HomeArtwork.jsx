// Original decorative line art for Nimrod's paper interface, not mission cover art.
export function HomeMapArtwork() {
  return <svg className="home-map-art" viewBox="0 0 280 160" fill="none" aria-hidden="true" focusable="false">
    <ellipse cx="145" cy="137" rx="116" ry="13" fill="currentColor" opacity=".05" />
    <g stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round">
      <path d="m24 115 37-75 58 11 56-22 42 75-57 24-59-11-53 16Z" fill="var(--paper-card)" />
      <path d="m61 40 40 77m18-66 41 77m15-99 42 75" opacity=".4" />
      <path d="m58 99 15-25 15 25m-22-12 7-13 6 12m32-6 13-17 17 13 15-16 20 27" />
      <path d="M74 111c6-17 27-1 36-15s23 0 32-11 21 0 30-9" strokeDasharray="3 5" />
      <path d="m161 60 9 9m-9 0 9-9" />
      <circle cx="207" cy="100" r="29" fill="var(--paper-card)" />
      <circle cx="207" cy="100" r="23" opacity=".45" />
      <path d="m207 78 7 22-7 22-7-22Z" fill="currentColor" fillOpacity=".08" />
      <path d="m185 100 22-7 22 7-22 7Zm22-29v9m0 40v9m-29-29h9m40 0h9" />
      <path d="M225 48v-9a5 5 0 0 1 10 0v9m-15 0h20l5 12v31h-30V60Zm-5 12h30m-23-1v32m15-32v32m-22 0h30" />
      <path d="M225 77c-3 9 9 10 8 3l-4-9c1 6-2 5-4 6Z" fill="currentColor" fillOpacity=".24" />
      <path d="M254 104c7-20-1-40 9-57m-8 38c-12-3-9-11-9-11 8 0 9 7 9 11Zm2-18c11-2 12-9 12-9-9-1-12 9-12 9ZM32 54l6-6m-6 0 6 6M196 18v8m-4-4h8" opacity=".6" />
    </g>
  </svg>;
}

export function TavernDoorArtwork() {
  return <svg className="home-tavern-art" viewBox="0 0 320 150" fill="none" aria-hidden="true" focusable="false">
    <path d="M0 150V0h320v150" fill="currentColor" opacity=".035" />
    <path d="M112 150V77a48 48 0 0 1 96 0v73" fill="currentColor" opacity=".08" />
    <g stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
      <path d="M100 146V77a60 60 0 0 1 120 0v69m-108 0V77a48 48 0 0 1 96 0v69" />
      <path d="M120 142V77a40 40 0 0 1 80 0v65Zm40-105v105m-26-95v95m52-95v95m-66-38h80m-80 26h80" />
      <path d="m102 59 12 4m-5-21 10 7m3-21 7 11m12-19 3 12m16-16v12m19-9-4 13m19-5-7 11m21 3-10 8m16 10-12 4M100 84h12m-12 25h12m-12 24h12m96-49h12m-12 25h12m-12 24h12" opacity=".65" />
      <circle cx="176" cy="105" r="3" />
      <path d="M230 45h38m-19 0v15m-8 0h16l4 9v23h-24V69Zm-4 9h24m-16 1v20m8-20v20m-17 2h26" />
      <path d="m247 72-4 10 6 2 4-5Z" fill="currentColor" fillOpacity=".22" />
      <path d="M56 139c10-24 4-62 23-84m-14 54c-15-4-15-18-15-18 14 3 15 18 15 18Zm2-24c17 0 21-12 21-12-16-1-21 12-21 12ZM28 144h265M84 146h152m-157-4 6-12h150l5 12" opacity=".6" />
    </g>
  </svg>;
}
