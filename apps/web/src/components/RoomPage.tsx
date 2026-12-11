import type { CSSProperties, WheelEvent } from "react";
import { useEffect, useRef, useState } from "react";

const weatherClear = new URL(
  "../assets/images/room/weather/weather-clear.webp",
  import.meta.url,
).href;
const weatherCloudy = new URL(
  "../assets/images/room/weather/weather-cloudy.webp",
  import.meta.url,
).href;
const weatherFog = new URL(
  "../assets/images/room/weather/weather-fog.webp",
  import.meta.url,
).href;
const weatherDrizzle = new URL(
  "../assets/images/room/weather/weather-drizzle.webp",
  import.meta.url,
).href;
const weatherRain = new URL(
  "../assets/images/room/weather/weather-rain.webp",
  import.meta.url,
).href;
const weatherSnow = new URL(
  "../assets/images/room/weather/weather-snow.webp",
  import.meta.url,
).href;
const weatherThunder = new URL(
  "../assets/images/room/weather/weather-thunder.webp",
  import.meta.url,
).href;
const roomTable = new URL(
  "../assets/images/room/turntable-table.webp",
  import.meta.url,
).href;
const roomCabinet = new URL(
  "../assets/images/room/record-cabinet.webp",
  import.meta.url,
).href;
const roomComputer = new URL(
  "../assets/images/room/computer.webp",
  import.meta.url,
).href;
const roomPlaylist = new URL(
  "../assets/images/room/playlist.webp",
  import.meta.url,
).href;

const weatherAssets = {
  clear: weatherClear,
  cloudy: weatherCloudy,
  fog: weatherFog,
  drizzle: weatherDrizzle,
  rain: weatherRain,
  snow: weatherSnow,
  thunder: weatherThunder,
} as const;

type WeatherKind = keyof typeof weatherAssets;

interface OpenMeteoCurrentWeather {
  weather_code?: number;
}

interface OpenMeteoForecast {
  current?: OpenMeteoCurrentWeather;
}

interface RoomWeatherStyle extends CSSProperties {
  "--room-weather-image": string;
}

interface RoomPageProps {
  active: boolean;
  onEnterTable: () => void;
  onEnterCabinet: () => void;
  onEnterComputer: () => void;
  onEnterPlaylist: () => void;
}

export function RoomPage({
  active,
  onEnterTable,
  onEnterCabinet,
  onEnterComputer,
  onEnterPlaylist
}: RoomPageProps) {
  const pageRef = useRef<HTMLElement | null>(null);
  const weatherKind = useRoomWeather();
  const roomStyle: RoomWeatherStyle = {
    "--room-weather-image": weatherKind ? `url("${weatherAssets[weatherKind]}")` : "none",
  };

  useEffect(() => {
    const page = pageRef.current;
    if (!page) return;
    const maxScrollX = page.scrollWidth - page.clientWidth;
    if (maxScrollX > 0) {
      page.scrollLeft = Math.min(maxScrollX, Math.max(0, page.scrollWidth * 0.375 - page.clientWidth / 2));
    }
    const maxScrollY = page.scrollHeight - page.clientHeight;
    if (maxScrollY > 0) {
      page.scrollTop = maxScrollY / 2;
    }
  }, []);

  function handleWheel(event: WheelEvent<HTMLElement>) {
    const page = event.currentTarget;
    if (page.scrollWidth <= page.clientWidth) return;
    if (Math.abs(event.deltaY) > Math.abs(event.deltaX)) {
      page.scrollLeft += event.deltaY;
    }
  }

  return (
    <main
      ref={pageRef}
      className={`room-page ${!active ? "is-inactive" : ""}`}
      aria-hidden={!active}
      onWheel={handleWheel}
    >
      <div className="room-stage" style={roomStyle}>
      <button
        className="room-table-entry"
        type="button"
        aria-label="进入唱片机"
        onClick={onEnterTable}
      >
        <img
          src={roomTable}
          alt=""
          aria-hidden="true"
          draggable={false}
        />
      </button>
      <button
        className="room-cabinet-entry"
        type="button"
        aria-label="打开唱片柜"
        onClick={onEnterCabinet}
      >
        <img
          src={roomCabinet}
          alt=""
          aria-hidden="true"
          draggable={false}
        />
      </button>
      <button
        className="room-computer-entry"
        type="button"
        aria-label="打开音乐电脑"
        onClick={onEnterComputer}
      >
        <img
          src={roomComputer}
          alt=""
          aria-hidden="true"
          draggable={false}
        />
      </button>
      <button
        className="room-playlist-entry"
        type="button"
        aria-label="打开播放列表"
        onClick={onEnterPlaylist}
      >
        <img
          src={roomPlaylist}
          alt=""
          aria-hidden="true"
          draggable={false}
        />
      </button>
      </div>
    </main>
  );
}

function useRoomWeather() {
  const [weatherKind, setWeatherKind] = useState<WeatherKind>();

  useEffect(() => {
    const controller = new AbortController();
    let cancelled = false;

    getBrowserCoordinates()
      .then((coords) => fetchCurrentWeatherCode(coords, controller.signal))
      .then((code) => {
        if (!cancelled) setWeatherKind(mapWeatherCodeToKind(code));
      })
      .catch(() => {
        if (!cancelled) setWeatherKind("clear");
      });

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, []);

  return weatherKind;
}

function getBrowserCoordinates() {
  return new Promise<GeolocationCoordinates>((resolve, reject) => {
    if (!navigator.geolocation) {
      reject(new Error("Geolocation is unavailable."));
      return;
    }

    navigator.geolocation.getCurrentPosition(
      (position) => resolve(position.coords),
      reject,
      {
        enableHighAccuracy: false,
        maximumAge: 30 * 60 * 1000,
        timeout: 8000,
      },
    );
  });
}

async function fetchCurrentWeatherCode(coords: GeolocationCoordinates, signal: AbortSignal) {
  const params = new URLSearchParams({
    latitude: coords.latitude.toFixed(4),
    longitude: coords.longitude.toFixed(4),
    current: "weather_code",
    timezone: "auto",
  });
  const response = await fetch(`https://api.open-meteo.com/v1/forecast?${params}`, { signal });

  if (!response.ok) {
    throw new Error(`Open-Meteo weather request failed: ${response.status}`);
  }

  const forecast = await response.json() as OpenMeteoForecast;
  if (typeof forecast.current?.weather_code !== "number") {
    throw new Error("Open-Meteo response did not include current.weather_code.");
  }

  return forecast.current.weather_code;
}

function mapWeatherCodeToKind(code: number): WeatherKind {
  if (code === 0) return "clear";
  if (code >= 1 && code <= 3) return "cloudy";
  if (code === 45 || code === 48) return "fog";
  if ((code >= 51 && code <= 57)) return "drizzle";
  if ((code >= 61 && code <= 67) || (code >= 80 && code <= 82)) return "rain";
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return "snow";
  if (code === 95 || code === 96 || code === 99) return "thunder";

  return "clear";
}
