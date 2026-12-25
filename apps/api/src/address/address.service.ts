import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { AddressSuggestion } from '@re-property-crm/shared';

const NOMINATIM_USER_AGENT = 'RE-Property-CRM/1.0 (property-management)';
const US_VIEWBOX = { west: -125, north: 49, east: -66, south: 24 };
const HOUSE_NUMBER_PATTERN = /^(\d+[\w-]*)\s+(.+)/;

type GeoBias = { lat: number; lon: number };

type GeoapifyFeature = {
  properties: {
    place_id?: string;
    formatted?: string;
    address_line1?: string;
    street?: string;
    housenumber?: string;
    city?: string;
    state?: string;
    state_code?: string;
    postcode?: string;
    country_code?: string;
    lat?: number;
    lon?: number;
  };
};

type NominatimResult = {
  place_id: number;
  display_name: string;
  importance?: number;
  lat?: string;
  lon?: string;
  address?: Record<string, string | undefined>;
};

type CensusMatch = {
  matchedAddress?: string;
  coordinates?: {
    x?: number;
    y?: number;
  };
  addressComponents?: {
    city?: string;
    state?: string;
    zip?: string;
    streetName?: string;
    suffixType?: string;
    fromAddress?: string;
    toAddress?: string;
  };
};

function parseCoordinate(
  value: number | string | null | undefined,
  min: number,
  max: number,
): number | null {
  if (value == null || value === '') {
    return null;
  }
  const parsed = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(parsed) || parsed < min || parsed > max) {
    return null;
  }
  return parsed;
}

@Injectable()
export class AddressService {
  private stateByCoords = new Map<string, string>();

  constructor(private readonly config: ConfigService) {}

  async suggest(
    query: string,
    bias?: GeoBias,
    stateHint?: string,
  ): Promise<AddressSuggestion[]> {
    const trimmed = query.trim();
    if (trimmed.length < 3) {
      return [];
    }

    const apiKey = this.config.get<string>('GEOAPIFY_API_KEY')?.trim();
    const [census, geoapify, nominatim] = await Promise.all([
      this.suggestCensus(trimmed, bias, stateHint),
      apiKey ? this.suggestGeoapify(trimmed, apiKey, bias) : Promise.resolve([]),
      this.suggestNominatim(trimmed, bias),
    ]);

    const merged = this.mergeSuggestions([...census, ...geoapify, ...nominatim]);
    return this.rankSuggestions(trimmed, merged).slice(0, 8);
  }

  private mergeSuggestions(rows: AddressSuggestion[]): AddressSuggestion[] {
    const seen = new Set<string>();
    const out: AddressSuggestion[] = [];

    for (const row of rows) {
      const key = [
        row.addressLine1,
        row.city,
        row.region,
        row.postalCode,
      ]
        .join('|')
        .toLowerCase();
      if (seen.has(key)) {
        continue;
      }
      seen.add(key);
      out.push(row);
    }

    return out;
  }

  private rankSuggestions(
    query: string,
    rows: AddressSuggestion[],
  ): AddressSuggestion[] {
    const houseMatch = query.match(HOUSE_NUMBER_PATTERN);
    const houseNumber = houseMatch?.[1]?.toLowerCase();
    const streetHint = houseMatch?.[2]?.toLowerCase() ?? query.toLowerCase();

    return [...rows].sort((a, b) => {
      const score = (row: AddressSuggestion) => {
        let points = 0;
        const line = row.addressLine1.toLowerCase();
        if (houseNumber && line.startsWith(`${houseNumber} `)) {
          points += 40;
        }
        if (this.streetTokens(streetHint).some((token) => line.includes(token))) {
          points += 20;
        }
        if (row.postalCode) {
          points += 5;
        }
        if (row.city) {
          points += 3;
        }
        if (row.source === 'census') {
          points += 50;
        }
        return points;
      };

      return score(b) - score(a);
    });
  }

  private streetTokens(street: string): string[] {
    return street
      .toLowerCase()
      .split(/\s+/)
      .map((part) => part.replace(/[^a-z0-9]/g, ''))
      .filter((part) => part.length > 2);
  }

  private async suggestCensus(
    query: string,
    bias?: GeoBias,
    stateHint?: string,
  ): Promise<AddressSuggestion[]> {
    if (!HOUSE_NUMBER_PATTERN.test(query)) {
      return [];
    }

    const stateCode =
      this.normalizeStateHint(stateHint) ??
      (bias ? await this.resolveUsStateCode(bias) : null);
    if (!stateCode) {
      return [];
    }

    const url = new URL(
      'https://geocoding.geo.census.gov/geocoder/locations/onelineaddress',
    );
    url.searchParams.set('address', `${query}, ${stateCode}`);
    url.searchParams.set('benchmark', 'Public_AR_Current');
    url.searchParams.set('format', 'json');

    const response = await fetch(url);
    if (!response.ok) {
      return [];
    }

    const body = (await response.json()) as {
      result?: { addressMatches?: CensusMatch[] };
    };
    const matches = body.result?.addressMatches ?? [];

    return matches
      .map((match, index) => this.mapCensus(match, index))
      .filter((row): row is AddressSuggestion => row !== null);
  }

  private mapCensus(
    match: CensusMatch,
    index: number,
  ): AddressSuggestion | null {
    const matched = match.matchedAddress?.trim();
    if (!matched) {
      return null;
    }

    const parts = matched.split(',').map((part) => part.trim());
    if (parts.length < 3) {
      return null;
    }

    const addressLine1 = this.titleCaseAddress(parts[0] ?? '');
    const city = parts[1] ?? '';
    const region = parts[2] ?? '';
    const postalCode = parts[3] ?? match.addressComponents?.zip ?? '';

    return {
      id: `census-${index}-${matched}`,
      label: matched,
      addressLine1,
      city,
      region,
      postalCode,
      latitude: parseCoordinate(match.coordinates?.y, -90, 90),
      longitude: parseCoordinate(match.coordinates?.x, -180, 180),
      source: 'census',
    };
  }

  private async resolveUsStateCode(bias: GeoBias): Promise<string | null> {
    const key = `${bias.lat.toFixed(2)},${bias.lon.toFixed(2)}`;
    const cached = this.stateByCoords.get(key);
    if (cached) {
      return cached;
    }

    const url = new URL('https://nominatim.openstreetmap.org/reverse');
    url.searchParams.set('lat', String(bias.lat));
    url.searchParams.set('lon', String(bias.lon));
    url.searchParams.set('format', 'json');
    url.searchParams.set('addressdetails', '1');

    const response = await fetch(url, {
      headers: { 'User-Agent': NOMINATIM_USER_AGENT },
    });
    if (!response.ok) {
      return null;
    }

    const body = (await response.json()) as {
      address?: Record<string, string | undefined>;
    };
    const iso = body.address?.['ISO3166-2-lvl4'];
    const fromIso =
      iso?.startsWith('US-') ? iso.slice(3) : body.address?.state;
    const stateCode = fromIso?.trim().toUpperCase() ?? null;
    if (stateCode) {
      this.stateByCoords.set(key, stateCode);
    }
    return stateCode;
  }

  private async suggestGeoapify(
    query: string,
    apiKey: string,
    bias?: GeoBias,
  ): Promise<AddressSuggestion[]> {
    const url = new URL('https://api.geoapify.com/v1/geocode/autocomplete');
    url.searchParams.set('text', query);
    url.searchParams.set('apiKey', apiKey);
    url.searchParams.set('limit', '8');
    url.searchParams.set('lang', 'en');
    url.searchParams.set('filter', 'countrycode:us');

    if (bias) {
      url.searchParams.set(
        'bias',
        `proximity:${bias.lon.toFixed(6)},${bias.lat.toFixed(6)}`,
      );
    }

    const response = await fetch(url);
    if (!response.ok) {
      return [];
    }

    const body = (await response.json()) as { features?: GeoapifyFeature[] };
    const features = body.features ?? [];

    return features
      .map((feature, index) => this.mapGeoapify(feature, index))
      .filter((row): row is AddressSuggestion => row !== null);
  }

  private mapGeoapify(
    feature: GeoapifyFeature,
    index: number,
  ): AddressSuggestion | null {
    const props = feature.properties;
    if (props.country_code && props.country_code.toLowerCase() !== 'us') {
      return null;
    }

    const addressLine1 =
      props.address_line1?.trim() ||
      [props.housenumber, props.street].filter(Boolean).join(' ').trim() ||
      '';

    if (!addressLine1) {
      return null;
    }

    const city = props.city?.trim() ?? '';
    const region = (props.state_code ?? props.state)?.trim() ?? '';
    const postalCode = props.postcode?.trim() ?? '';
    const label =
      props.formatted?.trim() ||
      [addressLine1, city, region, postalCode].filter(Boolean).join(', ');

    return {
      id: props.place_id ?? `geoapify-${index}-${label}`,
      label,
      addressLine1,
      city,
      region,
      postalCode,
      latitude: parseCoordinate(props.lat, -90, 90),
      longitude: parseCoordinate(props.lon, -180, 180),
      source: 'geoapify',
    };
  }

  private async suggestNominatim(
    query: string,
    bias?: GeoBias,
  ): Promise<AddressSuggestion[]> {
    const url = new URL('https://nominatim.openstreetmap.org/search');
    url.searchParams.set('format', 'json');
    url.searchParams.set('addressdetails', '1');
    url.searchParams.set('countrycodes', 'us');
    url.searchParams.set('limit', '12');
    url.searchParams.set('q', query);

    if (bias) {
      const pad = 1.25;
      const west = bias.lon - pad;
      const east = bias.lon + pad;
      const south = bias.lat - pad;
      const north = bias.lat + pad;
      url.searchParams.set(
        'viewbox',
        `${west},${north},${east},${south}`,
      );
      url.searchParams.set('bounded', '1');
    } else {
      url.searchParams.set(
        'viewbox',
        `${US_VIEWBOX.west},${US_VIEWBOX.north},${US_VIEWBOX.east},${US_VIEWBOX.south}`,
      );
    }

    const response = await fetch(url, {
      headers: { 'User-Agent': NOMINATIM_USER_AGENT },
    });
    if (!response.ok) {
      return [];
    }

    const body = (await response.json()) as NominatimResult[];

    return body
      .map((item) => this.mapNominatim(item))
      .filter((row): row is AddressSuggestion => row !== null);
  }

  private mapNominatim(item: NominatimResult): AddressSuggestion | null {
    const addr = item.address;
    if (!addr) {
      return null;
    }

    const road =
      addr.road ??
      addr.residential ??
      addr.pedestrian ??
      addr.highway ??
      item.display_name.split(',')[0];
    if (!road) {
      return null;
    }

    const addressLine1 = addr.house_number
      ? `${addr.house_number} ${road}`.trim()
      : road.trim();

    const city =
      addr.city ??
      addr.town ??
      addr.village ??
      addr.hamlet ??
      addr.municipality ??
      '';

    const region =
      addr['ISO3166-2-lvl4']?.replace('US-', '') ?? addr.state ?? '';
    const postalCode = addr.postcode ?? '';
    const label =
      item.display_name ||
      [addressLine1, city, region, postalCode].filter(Boolean).join(', ');

    return {
      id: `nominatim-${item.place_id}`,
      label,
      addressLine1: this.titleCaseAddress(addressLine1),
      city,
      region,
      postalCode,
      latitude: parseCoordinate(item.lat, -90, 90),
      longitude: parseCoordinate(item.lon, -180, 180),
      source: 'nominatim',
    };
  }

  private titleCaseAddress(value: string): string {
    return value
      .toLowerCase()
      .replace(/\b([a-z])/g, (match) => match.toUpperCase());
  }

  private normalizeStateHint(stateHint?: string): string | null {
    const trimmed = stateHint?.trim();
    if (!trimmed) {
      return null;
    }
    if (trimmed.length === 2) {
      return trimmed.toUpperCase();
    }
    return null;
  }
}