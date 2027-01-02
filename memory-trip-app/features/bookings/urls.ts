/** The page with all bookings of a trip. */
export const bookingsHref = (tripId: string) => `/trips/${tripId}/bookings`;
/** One of them there. */
export const bookingHref = (tripId: string, id: string) => `${bookingsHref(tripId)}#${id}`;

export const ticketUrl = (pictureId: string) => `/api/tickets/${pictureId}`;
export const ticketThumbUrl = (pictureId: string) => `${ticketUrl(pictureId)}?size=thumb`;
