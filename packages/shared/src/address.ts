const trimSeparators = (value: string) => value.replace(/^[\s,;/]+|[\s,;/]+$/g, '');
const provinces = new Set(`
  adana adiyaman afyonkarahisar agri aksaray amasya ankara antalya ardahan artvin aydin
  balikesir bartin batman bayburt bilecik bingol bitlis bolu burdur bursa
  canakkale cankiri corum denizli diyarbakir duzce edirne elazig erzincan erzurum eskisehir
  gaziantep giresun gumushane hakkari hatay igdir isparta istanbul izmir
  kahramanmaras karabuk karaman kars kastamonu kayseri kilis kirikkale kirklareli kirsehir kocaeli konya kutahya
  malatya manisa mardin mersin mugla mus nevsehir nigde ordu osmaniye rize
  sakarya samsun sanliurfa siirt sinop sirnak sivas tekirdag tokat trabzon tunceli
  usak van yalova yozgat zonguldak
`.trim().split(/\s+/));
const isProvince = (value: string) => provinces.has(value.toLocaleLowerCase('tr-TR').normalize('NFD').replace(/\p{M}/gu, '').replace(/ı/g, 'i'));

// Ek-16 stores each address in one free-text cell. Recognize the components
// that are explicitly present before passing them to the application form.
export function residenceAddressComponents(address: string) {
  let remaining = address.normalize('NFKC').replace(/\s+/g, ' ').trim();
  const neighborhoodMatch = /^(?:mahalle|mah|mh)\s*[:.]\s*([^,;/]+)(?=[,;/])/iu.exec(remaining)
    ?? /^([\p{L}\p{N}.'’ -]+?\s+(?:mahalles[iıİ]|mahalle|mah|mh)\.?)(?![\p{L}])/iu.exec(remaining);
  const neighborhood = neighborhoodMatch?.[1]?.trim() ?? '';
  if (neighborhoodMatch) remaining = trimSeparators(remaining.slice(neighborhoodMatch[0].length));

  const streetMatch = /^(?:cadde\s*\/\s*sokak|cadde|sokak)\s*:\s*([^,;/]+)(?=[,;/])/iu.exec(remaining)
    ?? /^([\p{L}\p{N}.'’ -]+\s+(?:caddes[iıİ]|cadde|cad|cd|soka[ğg][ıiİ]|sokak|sok|sk|bulvar[ıiİ]|bulvar|blv)\.?)(?![\p{L}])/iu.exec(remaining);
  const street = streetMatch?.[1]?.trim() ?? '';
  if (streetMatch) remaining = trimSeparators(remaining.slice(streetMatch[0].length));

  const apartmentMatch = /(?<![\p{L}\p{N}])(?:da[iıİ]re|d|[iıİ]ç\s+kap[ıiİ])\.?\s*(?:(?:no(?:su)?|numaras[ıiİ])\.?\s*)?[:#]?\s*(\d+[\p{L}]?|müstak[iıİ]l)(?![\p{L}\p{N}])/iu.exec(remaining);
  const buildingText = remaining.slice(0, apartmentMatch?.index ?? remaining.length);
  const buildingMatch = /(?<![\p{L}\p{N}])(?:(?:d[ıiİ]ş\s+kap[ıiİ]|bina)\s*(?:(?:no(?:su)?|numaras[ıiİ])\.?\s*)?|no(?:su)?\.?|numaras[ıiİ])\s*[:#]?\s*(\d+[\p{L}]?(?:\s*\/\s*[\p{L}](?![\p{L}\p{N}]))?)(?:\s*\/\s*(\d+[\p{L}]?))?(?![\p{L}\p{N}])/iu.exec(buildingText);
  const detachedMatch = /(?<![\p{L}])müstak[iıİ]l(?![\p{L}])/iu.exec(remaining);
  const buildingNumber = buildingMatch?.[1]?.replace(/\s*\/\s*/g, '/') ?? '';
  // Numeric No:12/4 contains both numbers; No:12/A keeps the letter in the building number.
  const explicitApartment = apartmentMatch?.[1] ?? detachedMatch?.[0];
  const compactApartment = buildingMatch?.[2];
  const apartmentNumber = explicitApartment && compactApartment && explicitApartment !== compactApartment
    ? '' : explicitApartment ?? compactApartment ?? '';

  const endOf = (match: RegExpExecArray | null) => match ? match.index + match[0].length : 0;
  const location = trimSeparators(remaining.slice(Math.max(endOf(buildingMatch), endOf(apartmentMatch), endOf(detachedMatch))))
    .replace(/^\d{5}(?:\s+|[,;]\s*)/, '')
    .replace(/(?:\s+|\s*[/,;]\s*)türkiye$/iu, '').trim();
  const districtMatch = /(?:^|[\s,;/])(?:[iıİ]lçe(?:s[iıİ])?|bölge)\s*:\s*([\p{L}.'’ -]+?)(?=\s+(?:[iıİ]l(?:[iıİ])?|şeh[iıİ]r)\s*:|[,;/]|$)/iu.exec(location);
  const cityMatch = /(?:^|[\s,;/])(?:[iıİ]l(?:[iıİ])?|şeh[iıİ]r)\s*:\s*([\p{L}.'’ -]+?)(?=\s+(?:[iıİ]lçe(?:s[iıİ])?|bölge)\s*:|[,;/]|$)/iu.exec(location);
  let district = districtMatch?.[1]?.trim() ?? '';
  let city = cityMatch?.[1]?.trim() ?? '';
  if (!district && !city) {
    const separated = location.split(/\s*[,;/]\s*/);
    const anchored = Boolean(neighborhood || street || buildingNumber || apartmentNumber);
    const names = separated.length === 1 && anchored ? location.split(/\s+/) : separated;
    if (names.length === 1 && anchored && isProvince(names[0]!)) {
      city = names[0]!;
    } else if (names.length === 2 && names.every(name => /^[\p{L}][\p{L}.'’ -]*$/u.test(name))) {
      const [first, last] = [names[0]!, names[1]!];
      // A province identifies the order even when the address uses city/district.
      // Unlabelled whitespace alone cannot distinguish a place from a building detail.
      if (isProvince(last) || separated.length === 2 && !isProvince(first)) [district, city] = [first, last];
      else if (isProvince(first)) [district, city] = [last, first];
    }
  }
  return { neighborhood, street, buildingNumber, apartmentNumber, district, city };
}

export function companyAddressComponents(address: string) {
  const parts = residenceAddressComponents(address);
  return {
    companyNeighborhood: parts.neighborhood,
    companyStreet: parts.street,
    companyBuildingNumber: parts.buildingNumber,
    companyApartmentNumber: parts.apartmentNumber,
    companyDistrict: parts.district,
    companyCity: parts.city,
  };
}
