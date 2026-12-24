// Places to hold the verdict against what is known.
// The last column is the Kp at which SpaceWeatherLive lists the city (fetched 24 December 2026):
// "a reasonable chance to see auroras" with a clear view to the horizon and a dark sky.
export const REFERENCES: [string, number, number, number | null][] = [
  ['Kilpisjärvi', 69.05, 20.8, null], ['Tromsø', 69.65, 18.96, 0], ['Kiruna', 67.86, 20.22, null], ['Rovaniemi', 66.5, 25.73, null], ['Reykjavik', 64.15, -21.94, 0],
  ['Yellowknife', 62.45, -114.37, null], ['Churchill', 58.77, -94.17, null], ['Fairbanks', 64.84, -147.72, 1], ['Umeå', 63.83, 20.26, 2], ['Anchorage', 61.22, -149.9, 2],
  ['Stockholm', 59.33, 18.07, 4], ['Oslo', 59.91, 10.75, 4], ['Helsinki', 60.17, 24.94, 4], ['Göteborg', 57.71, 11.97, 5],
  ['Edinburgh', 55.95, -3.2, 5], ['Copenhagen', 55.68, 12.57, null], ['Hamburg', 53.55, 10, 6], ['London', 51.51, -0.13, 7],
  ['Winnipeg', 49.9, -97.1, 2], ['Calgary', 51.05, -114.09, 3], ['Minneapolis', 44.98, -93.27, 4], ['Seattle', 47.6, -122.3, 5], ['Chicago', 41.88, -87.6, 5],
  ['Invercargill', -46.41, 168.35, 4], ['Hobart', -42.88, 147.33, 4], ['Queenstown', -45.03, 168.66, null],
];
