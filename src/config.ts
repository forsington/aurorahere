// Things the owner of a copy of this site may fill in. While a value is empty,
// nothing is shown for it.
export const config = {
  /** Address the site is served from, for canonical links and the sitemap. */
  siteUrl: '',
  /** Draw the folds and rays that aurora gathers in. With false, the plain average of the model. */
  structure: true,
  /** A "buy me a coffee" or sponsor page. */
  supportUrl: '',
  /** One link for guided aurora trips by country code. */
  tours: { NO: '', SE: '', FI: '', IS: '', CA: '', US: '', GL: '', GB: '' } as Record<string, string>,
  /**
   * Cloud forecast. MET Norway asks sites with real traffic to call it through a
   * caching proxy of their own: put the proxy's address here.
   */
  weatherUrl: 'https://api.met.no/weatherapi/locationforecast/2.0/compact',
  noaaUrl: 'https://services.swpc.noaa.gov/',
};
