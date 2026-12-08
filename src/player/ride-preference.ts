export const RIDE_LABELS = { bike: 'Bike', skate: 'Skateboard' } as const;
export type RideType = keyof typeof RIDE_LABELS;

const STORAGE_KEY = 'umass-ride';

export function loadRidePreference(): RideType {
  try {
    return typeof localStorage !== 'undefined' && localStorage.getItem(STORAGE_KEY) === 'skate' ? 'skate' : 'bike';
  } catch {
    return 'bike';
  }
}

export function saveRidePreference(ride: RideType): void {
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(STORAGE_KEY, ride);
  } catch {
    /* The current session still uses the selected ride. */
  }
}
