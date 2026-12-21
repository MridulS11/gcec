export interface LocationState {
  name: string;
  cities: string[];
}

export interface LocationCountry {
  code: string;
  dialCode: string;
  name: string;
  states: LocationState[];
}

export interface PincodeMatch {
  pincode: string;
  country: string;
  state: string;
  city: string;
}

export const SEEDED_LOCATIONS: LocationCountry[] = [
  {
    code: "IN",
    dialCode: "+91",
    name: "India",
    states: [
      {
        name: "Delhi",
        cities: ["New Delhi", "North Delhi", "South Delhi", "Dwarka", "Rohini"],
      },
      {
        name: "Uttar Pradesh",
        cities: ["Noida", "Greater Noida", "Lucknow", "Kanpur", "Agra", "Varanasi", "Prayagraj", "Ghaziabad"],
      },
      {
        name: "Maharashtra",
        cities: ["Mumbai", "Pune", "Nagpur", "Nashik", "Thane", "Aurangabad"],
      },
      {
        name: "Karnataka",
        cities: ["Bengaluru", "Mysuru", "Mangaluru", "Hubballi", "Manipal"],
      },
      {
        name: "Tamil Nadu",
        cities: ["Chennai", "Coimbatore", "Madurai", "Tiruchirappalli", "Vellore"],
      },
      {
        name: "Telangana",
        cities: ["Hyderabad", "Warangal", "Nizamabad", "Secunderabad"],
      },
      {
        name: "West Bengal",
        cities: ["Kolkata", "Howrah", "Durgapur", "Siliguri", "Kharagpur"],
      },
      {
        name: "Gujarat",
        cities: ["Ahmedabad", "Surat", "Vadodara", "Rajkot", "Gandhinagar"],
      },
      {
        name: "Rajasthan",
        cities: ["Jaipur", "Jodhpur", "Udaipur", "Kota", "Pilani", "Ajmer"],
      },
      {
        name: "Haryana",
        cities: ["Gurugram", "Faridabad", "Panipat", "Ambala", "Sonipat", "Rohtak"],
      },
      {
        name: "Punjab",
        cities: ["Chandigarh", "Ludhiana", "Amritsar", "Jalandhar", "Patiala"],
      },
      {
        name: "Kerala",
        cities: ["Kochi", "Thiruvananthapuram", "Kozhikode", "Thrissur"],
      },
      {
        name: "Madhya Pradesh",
        cities: ["Bhopal", "Indore", "Gwalior", "Jabalpur", "Ujjain"],
      },
      {
        name: "Bihar",
        cities: ["Patna", "Gaya", "Muzaffarpur", "Bhagalpur"],
      },
      {
        name: "Odisha",
        cities: ["Bhubaneswar", "Cuttack", "Rourkela", "Puri"],
      },
      {
        name: "Uttarakhand",
        cities: ["Dehradun", "Roorkee", "Haridwar", "Nainital"],
      },
    ],
  },
  {
    code: "US",
    dialCode: "+1",
    name: "United States",
    states: [
      {
        name: "California",
        cities: ["Sacramento", "San Francisco", "Los Angeles", "Stanford", "Berkeley", "San Diego", "San Jose"],
      },
      {
        name: "New York",
        cities: ["New York", "Albany", "Buffalo", "Ithaca", "Rochester"],
      },
      {
        name: "Massachusetts",
        cities: ["Boston", "Cambridge", "Worcester", "Amherst"],
      },
      {
        name: "Texas",
        cities: ["Austin", "Houston", "Dallas", "San Antonio", "College Station"],
      },
      {
        name: "Illinois",
        cities: ["Chicago", "Evanston", "Urbana", "Springfield"],
      },
      {
        name: "Pennsylvania",
        cities: ["Philadelphia", "Pittsburgh", "State College", "Harrisburg"],
      },
      {
        name: "New Jersey",
        cities: ["Princeton", "Newark", "Trenton", "New Brunswick"],
      },
      {
        name: "Washington",
        cities: ["Seattle", "Bellevue", "Spokane", "Olympia"],
      },
      {
        name: "Florida",
        cities: ["Miami", "Orlando", "Tampa", "Gainesville", "Tallahassee"],
      },
      {
        name: "Michigan",
        cities: ["Ann Arbor", "Detroit", "Lansing", "East Lansing"],
      },
      {
        name: "Georgia",
        cities: ["Atlanta", "Athens", "Savannah", "Augusta"],
      },
    ],
  },
  {
    code: "GB",
    dialCode: "+44",
    name: "United Kingdom",
    states: [
      {
        name: "England",
        cities: ["London", "Oxford", "Cambridge", "Manchester", "Birmingham", "Bristol", "Leeds"],
      },
      {
        name: "Scotland",
        cities: ["Edinburgh", "Glasgow", "St Andrews", "Aberdeen"],
      },
      {
        name: "Wales",
        cities: ["Cardiff", "Swansea", "Bangor"],
      },
      {
        name: "Northern Ireland",
        cities: ["Belfast", "Derry"],
      },
    ],
  },
  {
    code: "CA",
    dialCode: "+1",
    name: "Canada",
    states: [
      {
        name: "Ontario",
        cities: ["Toronto", "Ottawa", "Waterloo", "Kingston", "London"],
      },
      {
        name: "British Columbia",
        cities: ["Vancouver", "Victoria", "Burnaby", "Kelowna"],
      },
      {
        name: "Quebec",
        cities: ["Montreal", "Quebec City", "Sherbrooke"],
      },
      {
        name: "Alberta",
        cities: ["Edmonton", "Calgary", "Banff"],
      },
    ],
  },
  {
    code: "AU",
    dialCode: "+61",
    name: "Australia",
    states: [
      {
        name: "New South Wales",
        cities: ["Sydney", "Newcastle", "Wollongong"],
      },
      {
        name: "Victoria",
        cities: ["Melbourne", "Geelong", "Ballarat"],
      },
      {
        name: "Queensland",
        cities: ["Brisbane", "Gold Coast", "Cairns"],
      },
      {
        name: "Western Australia",
        cities: ["Perth", "Fremantle"],
      },
      {
        name: "South Australia",
        cities: ["Adelaide"],
      },
      {
        name: "Australian Capital Territory",
        cities: ["Canberra"],
      },
    ],
  },
  {
    code: "DE",
    dialCode: "+49",
    name: "Germany",
    states: [
      {
        name: "Bavaria",
        cities: ["Munich", "Nuremberg", "Augsburg"],
      },
      {
        name: "Berlin",
        cities: ["Berlin"],
      },
      {
        name: "Baden-Württemberg",
        cities: ["Heidelberg", "Stuttgart", "Karlsruhe", "Freiburg"],
      },
      {
        name: "Hesse",
        cities: ["Frankfurt", "Darmstadt", "Wiesbaden"],
      },
    ],
  },
  {
    code: "SG",
    dialCode: "+65",
    name: "Singapore",
    states: [
      {
        name: "Central Region",
        cities: ["Singapore", "Queenstown", "Bukit Merah"],
      },
      {
        name: "West Region",
        cities: ["Jurong West", "Clementi"],
      },
    ],
  },
  {
    code: "NP",
    dialCode: "+977",
    name: "Nepal",
    states: [
      {
        name: "Bagmati Province",
        cities: ["Kathmandu", "Lalitpur", "Bhaktapur", "Dhulikhel"],
      },
      {
        name: "Gandaki Province",
        cities: ["Pokhara", "Gorkha"],
      },
    ],
  },
  {
    code: "AE",
    dialCode: "+971",
    name: "United Arab Emirates",
    states: [
      {
        name: "Dubai",
        cities: ["Dubai", "Academic City"],
      },
      {
        name: "Abu Dhabi",
        cities: ["Abu Dhabi", "Al Ain"],
      },
      {
        name: "Sharjah",
        cities: ["Sharjah"],
      },
    ],
  },
  {
    code: "JP",
    dialCode: "+81",
    name: "Japan",
    states: [
      {
        name: "Tokyo",
        cities: ["Tokyo", "Shinjuku", "Bunkyo", "Hachioji"],
      },
      {
        name: "Kyoto",
        cities: ["Kyoto", "Uji"],
      },
      {
        name: "Osaka",
        cities: ["Osaka", "Suita"],
      },
    ],
  },
  {
    code: "FR",
    dialCode: "+33",
    name: "France",
    states: [
      {
        name: "Île-de-France",
        cities: ["Paris", "Saclay", "Versailles"],
      },
      {
        name: "Auvergne-Rhône-Alpes",
        cities: ["Lyon", "Grenoble"],
      },
    ],
  },
  {
    code: "BD",
    dialCode: "+880",
    name: "Bangladesh",
    states: [
      {
        name: "Dhaka Division",
        cities: ["Dhaka", "Gazipur", "Savar"],
      },
      {
        name: "Chattogram Division",
        cities: ["Chattogram", "Cox's Bazar"],
      },
    ],
  },
];

export const SEEDED_PINCODES: PincodeMatch[] = [
  // India
  { pincode: "110001", country: "India", state: "Delhi", city: "New Delhi" },
  { pincode: "201301", country: "India", state: "Uttar Pradesh", city: "Noida" },
  { pincode: "201309", country: "India", state: "Uttar Pradesh", city: "Noida" },
  { pincode: "400001", country: "India", state: "Maharashtra", city: "Mumbai" },
  { pincode: "411001", country: "India", state: "Maharashtra", city: "Pune" },
  { pincode: "560001", country: "India", state: "Karnataka", city: "Bengaluru" },
  { pincode: "600001", country: "India", state: "Tamil Nadu", city: "Chennai" },
  { pincode: "500001", country: "India", state: "Telangana", city: "Hyderabad" },
  { pincode: "700001", country: "India", state: "West Bengal", city: "Kolkata" },
  { pincode: "380001", country: "India", state: "Gujarat", city: "Ahmedabad" },
  { pincode: "302001", country: "India", state: "Rajasthan", city: "Jaipur" },
  { pincode: "226001", country: "India", state: "Uttar Pradesh", city: "Lucknow" },
  { pincode: "122001", country: "India", state: "Haryana", city: "Gurugram" },
  { pincode: "160001", country: "India", state: "Punjab", city: "Chandigarh" },
  { pincode: "682001", country: "India", state: "Kerala", city: "Kochi" },
  { pincode: "462001", country: "India", state: "Madhya Pradesh", city: "Bhopal" },
  { pincode: "800001", country: "India", state: "Bihar", city: "Patna" },
  { pincode: "751001", country: "India", state: "Odisha", city: "Bhubaneswar" },
  { pincode: "248001", country: "India", state: "Uttarakhand", city: "Dehradun" },
  // United States
  { pincode: "95814", country: "United States", state: "California", city: "Sacramento" },
  { pincode: "94102", country: "United States", state: "California", city: "San Francisco" },
  { pincode: "90001", country: "United States", state: "California", city: "Los Angeles" },
  { pincode: "94305", country: "United States", state: "California", city: "Stanford" },
  { pincode: "10001", country: "United States", state: "New York", city: "New York" },
  { pincode: "02108", country: "United States", state: "Massachusetts", city: "Boston" },
  { pincode: "02138", country: "United States", state: "Massachusetts", city: "Cambridge" },
  { pincode: "78701", country: "United States", state: "Texas", city: "Austin" },
  { pincode: "77001", country: "United States", state: "Texas", city: "Houston" },
  { pincode: "60601", country: "United States", state: "Illinois", city: "Chicago" },
  { pincode: "19102", country: "United States", state: "Pennsylvania", city: "Philadelphia" },
  { pincode: "08540", country: "United States", state: "New Jersey", city: "Princeton" },
  { pincode: "98101", country: "United States", state: "Washington", city: "Seattle" },
  { pincode: "33101", country: "United States", state: "Florida", city: "Miami" },
  { pincode: "48104", country: "United States", state: "Michigan", city: "Ann Arbor" },
  { pincode: "30301", country: "United States", state: "Georgia", city: "Atlanta" },
  // United Kingdom
  { pincode: "SW1A 1AA", country: "United Kingdom", state: "England", city: "London" },
  { pincode: "OX1 2JD", country: "United Kingdom", state: "England", city: "Oxford" },
  { pincode: "CB2 1TN", country: "United Kingdom", state: "England", city: "Cambridge" },
  { pincode: "M1 1AE", country: "United Kingdom", state: "England", city: "Manchester" },
  { pincode: "EH1 1YZ", country: "United Kingdom", state: "Scotland", city: "Edinburgh" },
  // Canada
  { pincode: "M5S 1A1", country: "Canada", state: "Ontario", city: "Toronto" },
  { pincode: "K1A 0A6", country: "Canada", state: "Ontario", city: "Ottawa" },
  { pincode: "V6T 1Z4", country: "Canada", state: "British Columbia", city: "Vancouver" },
  { pincode: "H3A 0G4", country: "Canada", state: "Quebec", city: "Montreal" },
  // Australia
  { pincode: "2000", country: "Australia", state: "New South Wales", city: "Sydney" },
  { pincode: "3000", country: "Australia", state: "Victoria", city: "Melbourne" },
  { pincode: "4000", country: "Australia", state: "Queensland", city: "Brisbane" },
  { pincode: "6000", country: "Australia", state: "Western Australia", city: "Perth" },
  { pincode: "5000", country: "Australia", state: "South Australia", city: "Adelaide" },
  { pincode: "2600", country: "Australia", state: "Australian Capital Territory", city: "Canberra" },
  // Germany
  { pincode: "80331", country: "Germany", state: "Bavaria", city: "Munich" },
  { pincode: "10115", country: "Germany", state: "Berlin", city: "Berlin" },
  { pincode: "69117", country: "Germany", state: "Baden-Württemberg", city: "Heidelberg" },
  { pincode: "60311", country: "Germany", state: "Hesse", city: "Frankfurt" },
  // Singapore
  { pincode: "119077", country: "Singapore", state: "Central Region", city: "Singapore" },
  { pincode: "639798", country: "Singapore", state: "West Region", city: "Jurong West" },
  // Nepal
  { pincode: "44600", country: "Nepal", state: "Bagmati Province", city: "Kathmandu" },
  { pincode: "44700", country: "Nepal", state: "Bagmati Province", city: "Lalitpur" },
  { pincode: "33700", country: "Nepal", state: "Gandaki Province", city: "Pokhara" },
  // Japan
  { pincode: "100-0001", country: "Japan", state: "Tokyo", city: "Tokyo" },
  { pincode: "606-8501", country: "Japan", state: "Kyoto", city: "Kyoto" },
  // France
  { pincode: "75005", country: "France", state: "Île-de-France", city: "Paris" },
  { pincode: "69001", country: "France", state: "Auvergne-Rhône-Alpes", city: "Lyon" },
  // Bangladesh
  { pincode: "1000", country: "Bangladesh", state: "Dhaka Division", city: "Dhaka" },
  { pincode: "4000", country: "Bangladesh", state: "Chattogram Division", city: "Chattogram" },
];

export function getSeededCountries(): string[] {
  return SEEDED_LOCATIONS.map((c) => c.name);
}

export function getStatesForCountry(countryName: string): string[] {
  if (!countryName) return [];
  const lower = countryName.trim().toLowerCase();
  const match = SEEDED_LOCATIONS.find((c) => c.name.toLowerCase() === lower);
  return match ? match.states.map((s) => s.name) : [];
}

export function getCitiesForState(
  countryName: string,
  stateName: string,
): string[] {
  if (!countryName || !stateName) return [];
  const cLower = countryName.trim().toLowerCase();
  const sLower = stateName.trim().toLowerCase();
  const country = SEEDED_LOCATIONS.find((c) => c.name.toLowerCase() === cLower);
  if (!country) return [];
  const state = country.states.find((s) => s.name.toLowerCase() === sLower);
  return state ? state.cities : [];
}

export function getCountryCodeByName(countryName: string): string | null {
  if (!countryName) return null;
  const lower = countryName.trim().toLowerCase();
  const match = SEEDED_LOCATIONS.find((c) => c.name.toLowerCase() === lower);
  return match ? match.code.toLowerCase() : null;
}

export function getDialCodeForCountry(countryName: string): string {
  if (!countryName) return "";
  const lower = countryName.trim().toLowerCase();
  const match = SEEDED_LOCATIONS.find((c) => c.name.toLowerCase() === lower);
  return match ? match.dialCode : "";
}

function normalizePin(val: string): string {
  return val.trim().toUpperCase().replace(/\s+/g, " ");
}

export function lookupSeededPincode(
  rawPincode: string,
  preferredCountry?: string,
): PincodeMatch | null {
  const normalized = normalizePin(rawPincode);
  if (!normalized) return null;
  const compact = normalized.replace(/\s+/g, "");

  const candidates = SEEDED_PINCODES.filter((item) => {
    const itemNorm = normalizePin(item.pincode);
    return itemNorm === normalized || itemNorm.replace(/\s+/g, "") === compact;
  });

  if (candidates.length === 0) return null;

  if (preferredCountry?.trim()) {
    const prefLower = preferredCountry.trim().toLowerCase();
    const preferred = candidates.find(
      (c) => c.country.toLowerCase() === prefLower,
    );
    if (preferred) return preferred;
  }

  return candidates[0];
}
