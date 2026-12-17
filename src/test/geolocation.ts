import { onTestFinished, vi } from 'vitest';

export interface PositionRequest {
  succeed: (latitude: number, longitude: number) => void;
  fail: () => void;
}

type Answer = (success: PositionCallback, failure: PositionErrorCallback | null | undefined) => void;

const PERMISSION_DENIED: GeolocationPositionError = {
  code: 1,
  message: 'User denied Geolocation',
  PERMISSION_DENIED: 1,
  POSITION_UNAVAILABLE: 2,
  TIMEOUT: 3,
};

function position(latitude: number, longitude: number): GeolocationPosition {
  const coords: GeolocationCoordinates = {
    latitude,
    longitude,
    accuracy: 12,
    altitude: null,
    altitudeAccuracy: null,
    heading: null,
    speed: null,
    toJSON: () => ({ latitude, longitude, accuracy: 12 }),
  };
  const timestamp = Date.now();
  return { coords, timestamp, toJSON: () => ({ coords, timestamp }) };
}

function answerPositions(answer: Answer): void {
  vi.spyOn(navigator.geolocation, 'getCurrentPosition').mockImplementation((success, failure) =>
    answer(success, failure),
  );
}

export function grantPosition(latitude: number, longitude: number): void {
  answerPositions((success) => success(position(latitude, longitude)));
}

export function denyPosition(): void {
  answerPositions((_success, failure) => failure?.(PERMISSION_DENIED));
}

export function deferPositions(): PositionRequest[] {
  const requests: PositionRequest[] = [];
  answerPositions((success, failure) => {
    requests.push({
      succeed: (latitude, longitude) => success(position(latitude, longitude)),
      fail: () => failure?.(PERMISSION_DENIED),
    });
  });
  return requests;
}

export function removeGeolocation(): void {
  const descriptor = Object.getOwnPropertyDescriptor(Navigator.prototype, 'geolocation');
  Reflect.deleteProperty(Navigator.prototype, 'geolocation');
  onTestFinished(() => {
    Object.defineProperty(Navigator.prototype, 'geolocation', descriptor ?? {});
  });
}
