import Papa from 'papaparse';

/**
 * Parse CSV string of tick data into structured objects.
 * Expected columns: <DATE>, <TIME>, <BID>, <ASK>, <LAST>, <VOLUME>, <FLAGS>
 *
 * @param {string} csvString - Raw CSV content
 * @returns {{ ticks: Array, error: string|null }}
 */
export function parseTickCSV(csvString) {
  const result = Papa.parse(csvString, {
    header: true,
    skipEmptyLines: true,
    dynamicTyping: false,
    transformHeader: (header) => header.replace(/[<>]/g, '').trim(),
  });

  if (result.errors.length > 0) {
    console.warn('CSV parse warnings:', result.errors.slice(0, 5));
  }

  const ticks = [];

  for (const row of result.data) {
    const dateStr = row['DATE'];
    const timeStr = row['TIME'];

    if (!dateStr || !timeStr) continue;

    // Parse date: 2026.01.01 -> 2026-01-01
    const dateParts = dateStr.split('.');
    if (dateParts.length !== 3) continue;
    const isoDate = `${dateParts[0]}-${dateParts[1]}-${dateParts[2]}`;

    // Parse time: 23:00:01.428 -> extract H:M:S.ms
    const timeParts = timeStr.split(':');
    if (timeParts.length < 3) continue;

    const hours = parseInt(timeParts[0], 10);
    const minutes = parseInt(timeParts[1], 10);
    const secAndMs = timeParts[2].split('.');
    const seconds = parseInt(secAndMs[0], 10);
    const ms = secAndMs.length > 1 ? parseInt(secAndMs[1], 10) : 0;

    // Create timestamp in seconds (UTC)
    const dt = new Date(`${isoDate}T${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}.${String(ms).padStart(3, '0')}Z`);
    const timestamp = dt.getTime();

    if (isNaN(timestamp)) continue;

    const bid = parseFloat(row['BID']) || 0;
    const ask = parseFloat(row['ASK']) || 0;
    const last = parseFloat(row['LAST']) || 0;
    const volume = parseFloat(row['VOLUME']) || 0;

    // Determine price: prefer BID, fallback to mid, then LAST
    let price = bid;
    if (!price && ask) price = ask;
    if (!price && bid && ask) price = (bid + ask) / 2;
    if (!price) price = last;
    if (!price) continue; // skip ticks with no price

    ticks.push({
      timestamp,
      price,
      bid,
      ask,
      last,
      volume,
    });
  }

  // Sort by timestamp
  ticks.sort((a, b) => a.timestamp - b.timestamp);

  return {
    ticks,
    error: ticks.length === 0 ? 'No valid ticks found in CSV' : null,
  };
}
