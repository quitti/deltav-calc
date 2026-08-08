# DE442 browser asset residuals

Dataset: `de442-browser-v1`

Asset: `/ephemeris/de442-browser-v1.08c49dc10bab022af2a22f8651d2d5dba292f3cd4deb79f2b8fd468cb7c76e94.bin` (12,584,088 bytes)

Asset SHA-256: `08c49dc10bab022af2a22f8651d2d5dba292f3cd4deb79f2b8fd468cb7c76e94`

## Validation outcome

- Worst heliocentric position error: `0.152287618 km` (gate `1 km`)
- Worst heliocentric velocity error: `0.000000521203 km/s` (gate `1e-06 km/s`)
- Position gate: `pass`
- Velocity gate: `pass`
- Random seed: `442`
- Random heliocentric epochs per endpoint: `5000` plus both coverage boundaries

## Endpoint residuals

| Target | Position error (km) | Velocity error (km/s) |
| ---: | ---: | ---: |
| 1 | 0.040301818 | 0.000000439566 |
| 2 | 0.152287618 | 0.000000521203 |
| 3 | 0.009587500 | 0.000000143924 |
| 4 | 0.016704972 | 0.000000167113 |
| 5 | 0.005041831 | 0.000000134583 |
| 6 | 0.004379915 | 0.000000138433 |
| 7 | 0.010324109 | 0.000000150703 |
| 8 | 0.004568127 | 0.000000134709 |
| 9 | 0.004639368 | 0.000000127126 |

The report compares the quantized browser coefficients against direct geometric DE442 SPICE states in J2000. Timings are deliberately excluded so identical builds produce identical reports.
