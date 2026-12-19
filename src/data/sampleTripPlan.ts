/** Simulated AI trip plan — placeholder until real AI / speech is wired in. */
export const SAMPLE_TRIP_PLAN = {
  prompt: '“A week in Portugal next spring…”',
  destination: 'Lisbon & Porto, Portugal',
  datesLabel: '12 – 19 Apr 2027',
  nights: 7,
  travellers: 2,
  totalLabel: '£1,840',
  perMonthLabel: '£460/m',
  monthsToSave: 4,
  highlights: ['Tram 28 through Alfama', 'Sintra day trip', 'Port cellars in Gaia'],
  costs: [
    { label: 'Flights', detail: 'London → Lisbon, Porto → London', amountLabel: '£420' },
    { label: 'Stays', detail: '4 nights Lisbon, 3 nights Porto', amountLabel: '£780' },
    { label: 'Food & drink', detail: '~£45 per person per day', amountLabel: '£360' },
    { label: 'Getting around', detail: 'Train Lisbon → Porto, metro passes', amountLabel: '£120' },
    { label: 'Activities', detail: 'Sintra palaces, port tasting, fado night', amountLabel: '£160' },
  ],
  itinerary: [
    { day: 'Day 1–2', title: 'Lisbon', detail: 'Alfama, Tram 28, Belém tower and pastéis de nata.' },
    { day: 'Day 3', title: 'Sintra', detail: 'Day trip to Pena Palace and Quinta da Regaleira.' },
    { day: 'Day 4', title: 'Lisbon', detail: 'LX Factory, Time Out Market, evening fado.' },
    { day: 'Day 5', title: 'Train to Porto', detail: '3-hour Alfa Pendular, Ribeira riverside walk.' },
    { day: 'Day 6–7', title: 'Porto', detail: 'Port cellars in Gaia, Livraria Lello, Douro sunset.' },
  ],
  savingsPlan: [
    { month: 'Dec', amountLabel: '£460' },
    { month: 'Jan', amountLabel: '£460' },
    { month: 'Feb', amountLabel: '£460' },
    { month: 'Mar', amountLabel: '£460' },
  ],
} as const;
