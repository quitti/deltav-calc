# Delta-v Calculator

This context defines the language used to describe transfer estimates between selectable Solar System endpoints. It keeps user-facing concepts distinct from the simplifying scientific assumptions behind them.

## Language

**Celestial body**:
A selectable Solar System object represented in the interface. The v1 set contains Mercury, Venus, Earth, Mars, Jupiter, Saturn, Uranus, Neptune, and Pluto.
_Avoid_: Stellar body, planet when referring to the complete set

**Departure body**:
The celestial body from which the transfer begins.
_Avoid_: Starting planet, source planet

**Destination body**:
The celestial body at which the transfer ends.
_Avoid_: Target planet, ending planet

**Endpoint barycenter**:
The ephemeris point used to represent a departure body or destination body. For a body with satellites, this may be the center of mass of the complete planetary system rather than the physical center of the named body.
_Avoid_: Planet center when the data represents a system barycenter

**Reference orbit**:
The idealized circular endpoint orbit used to convert hyperbolic-excess velocity into departure or capture delta-v. Its v1 radius is 100,000 km measured from the endpoint barycenter, not from a physical surface.
_Avoid_: Geostationary orbit, synchronous orbit, realistic parking orbit

**Departure date**:
A proleptic Gregorian calendar date on which a transfer begins, evaluated at 00:00 TDB. It defaults to the 15th day of the selected month.
_Avoid_: Launch window when referring to one date

**Maximum transfer duration**:
The longest permitted interval between departure and arrival for a search. It defaults to 720 days.
_Avoid_: Arrival date, mission duration

**Primary transfer**:
The minimum-total-delta-v direct transfer found within the configured maximum transfer duration and calculation assumptions.
_Avoid_: Fastest transfer, unconstrained optimal transfer

**Low-delta-v comparison**:
An optional minimum-delta-v result whose search horizon is the greater of the configured maximum duration or twice the nominal Hohmann transfer time, bounded by ephemeris coverage. It is shown separately from the primary transfer.
_Avoid_: Efficient mode, low-energy transfer

**Next idealized Hohmann opportunity**:
The first departure date on or after the selected date whose ephemeris geometry most closely matches the ideal circular, coplanar Hohmann phase relationship for the ordered route.
_Avoid_: Guaranteed launch window, next optimal transfer

**Plane-change-inclusive**:
A calculation assumption that retains the complete three-dimensional hyperbolic-excess velocity, including its component normal to the endpoint barycenter's instantaneous heliocentric orbital plane. It is the default.
_Avoid_: Realistic when other model simplifications remain

**Best-case alignment**:
A calculation assumption that removes the component of hyperbolic-excess velocity normal to the endpoint barycenter's instantaneous heliocentric orbital plane before computing the reference-orbit burn. It is an optimistic comparison.
_Avoid_: No plane change when the actual geometry has not been modeled

**Transfer-angle class**:
A descriptive label for the single zero-revolution prograde solution. It is short when the prograde endpoint angle is at most 180 degrees and long otherwise.
_Avoid_: Branch, low path, high path

**Solar clearance**:
The requirement that the minimum heliocentric radius along the actually flown Lambert arc exceed the IAU nominal solar radius of 695,700 km. Perihelion on an unflown part of the same conic does not violate this requirement.
_Avoid_: Rejecting a transfer solely from its full-conic perihelion

**Best-day search**:
A manual action that evaluates exactly 365 candidate departure dates: the selected date plus the following 364 calendar dates. Leap years do not expand the candidate set. The winning date is applied only through a separate **Use this date** action.
_Avoid_: Toggle, automatic recalculation, monthly optimization

**More digits**:
A display-format option that shows delta-v to four decimal places instead of the standard two. It does not change the calculation or make the estimate more accurate.
_Avoid_: More accurate, high-accuracy mode

**Effective departure epoch**:
The departure instant represented by the settled calculation and Solar System view. It is either the selected departure date or the winning date from a best-day search.
_Avoid_: Current date


## Example dialogue

> **Domain expert:** Set Earth as the departure body and Jupiter as the destination body. Use the endpoint barycenters and the default 100,000 km reference orbits.
>
> **Developer:** The departure date is 15 September 2032, the maximum transfer duration is 720 days, and plane-change-inclusive mode is on. Should I also request the low-delta-v comparison?
>
> **Domain expert:** Yes. Show it separately from the primary transfer, and keep the Solar System view at the effective departure epoch.
