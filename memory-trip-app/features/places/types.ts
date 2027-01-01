/** What a place of a trip and a wish have in common. */
export type PlaceDetails = {
  id: string;
  name: string;
  address: string | null;
  note: string | null;
  latitude: number | null;
  longitude: number | null;
};

export type PlaceDTO = PlaceDetails & { tripId: string };

export type PlaceWithTrip = PlaceDTO & { tripTitle: string };
