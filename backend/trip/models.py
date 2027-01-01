from django.db import models


class WeatherCache(models.Model):
    lat_rounded = models.FloatField()
    lon_rounded = models.FloatField()
    forecast_hour = models.DateTimeField()
    wind_mph = models.FloatField()
    rain_in_hr = models.FloatField()
    snow_in_hr = models.FloatField()
    fetched_at = models.DateTimeField(auto_now=True)

    class Meta:
        unique_together = ("lat_rounded", "lon_rounded", "forecast_hour")
