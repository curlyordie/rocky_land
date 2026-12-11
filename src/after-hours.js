export const cafeProfiles = {
  Moth:{handle:'mothprint',bio:'Printmaker. Usually inkier than intended.',portrait:'moth',voice:'Night-shift printmaker, dry and territorial about colour.'},
  Silt:{handle:'siltwheel',bio:'Wheel repairs and records with long intros.',portrait:'silt',voice:'Plain-spoken bicycle mechanic who takes their time.'},
  Iona:{handle:'ionafield',bio:'Field recordings and unfinished stories.',portrait:'iona',voice:'Sound recordist with a sharp ear for exaggeration.'}
};

// Existing worlds have a shared list. Seed a contact's thread from it the first time the room is opened.
export function cafeThreads(room) {
  const contacts={...room.threads};
  for (const exchange of room.exchanges ?? []) {
    if (contacts[exchange.handle] || !Object.hasOwn(cafeProfiles,exchange.handle)) continue;
    const exchanges=room.exchanges.filter(chat=>chat.handle===exchange.handle);
    contacts[exchange.handle]={visits:exchanges.length,exchanges};
  }
  return contacts;
}

export const cafeRelationship=visits=>visits>=4 ? 'Friend' : visits>=2 ? 'Getting to know each other' : 'New contact';
