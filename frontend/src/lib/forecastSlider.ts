export function sliderValueToForecastHour(sliderValue: number, departureTime: string): Date {
  const departure = new Date(departureTime);
  return new Date(departure.getTime() + sliderValue * 60 * 60 * 1000);
}
