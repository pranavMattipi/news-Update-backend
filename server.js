const express = require("express");
const cors = require("cors");
const axios = require("axios");
require("dotenv").config();

const app = express();
const PORT = process.env.PORT || 8000;

// CORS - allow frontend
app.use(
  cors({
    origin: [
      "http://localhost:5173", 
      "http://127.0.0.1:5173", 
      "https://news-update-frontend.vercel.app"
    ],
  })
);
app.use(express.json());

// Country name → ISO 2-letter code mapping for GNews
const COUNTRY_CODES = {
  afghanistan: "af", albania: "al", algeria: "dz", argentina: "ar",
  australia: "au", austria: "at", bangladesh: "bd", belgium: "be",
  brazil: "br", canada: "ca", chile: "cl", china: "cn",
  colombia: "co", cuba: "cu", "czech republic": "cz", czechia: "cz",
  denmark: "dk", egypt: "eg", finland: "fi", france: "fr",
  germany: "de", ghana: "gh", greece: "gr", "hong kong": "hk",
  hungary: "hu", india: "in", indonesia: "id", iran: "ir",
  iraq: "iq", ireland: "ie", israel: "il", italy: "it",
  japan: "jp", jordan: "jo", kenya: "ke", korea: "kr",
  "south korea": "kr", kuwait: "kw", lebanon: "lb", libya: "ly",
  malaysia: "my", mexico: "mx", morocco: "ma", myanmar: "mm",
  nepal: "np", netherlands: "nl", "new zealand": "nz", nigeria: "ng",
  "north korea": "kp", norway: "no", pakistan: "pk", palestine: "ps",
  peru: "pe", philippines: "ph", poland: "pl", portugal: "pt",
  qatar: "qa", romania: "ro", russia: "ru", "saudi arabia": "sa",
  senegal: "sn", serbia: "rs", singapore: "sg", slovakia: "sk",
  slovenia: "si", "south africa": "za", spain: "es", "sri lanka": "lk",
  sudan: "sd", sweden: "se", switzerland: "ch", syria: "sy",
  taiwan: "tw", thailand: "th", tunisia: "tn", turkey: "tr",
  ukraine: "ua", "united arab emirates": "ae", "united kingdom": "gb",
  "united states of america": "us", "united states": "us",
  uruguay: "uy", venezuela: "ve", vietnam: "vn", yemen: "ye",
  zimbabwe: "zw", ethiopia: "et", tanzania: "tz", uganda: "ug",
  mozambique: "mz", madagascar: "mg", cameroon: "cm",
  "ivory coast": "ci", "côte d'ivoire": "ci", angola: "ao",
  zambia: "zm", mali: "ml", "burkina faso": "bf", malawi: "mw",
  somalia: "so", "south sudan": "ss", chad: "td", niger: "ne",
  "sierra leone": "sl", "central african republic": "cf",
  mauritania: "mr", eritrea: "ec", togo: "tg", benin: "bj",
  burundi: "bi", rwanda: "rw", "republic of the congo": "cg",
  "democratic republic of the congo": "cd", "dem. rep. congo": "cd",
  congo: "cg", gabon: "ga", "equatorial guinea": "gq",
  botswana: "bw", namibia: "na", lesotho: "ls", gambia: "gm",
  guinea: "gn", "guinea-bissau": "gw", eswatini: "sz",
  swaziland: "sz", djibouti: "dj", comoros: "km",
  "cabo verde": "cv", "cape verde": "cv",
  "são tomé and príncipe": "st", seychelles: "sc",
  mauritius: "mu", libya: "ly",
  bolivia: "bo", paraguay: "py", guyana: "gy",
  suriname: "sr", ecuador: "ec", panama: "pa",
  "costa rica": "cr", honduras: "hn", "el salvador": "sv",
  guatemala: "gt", belize: "bz", nicaragua: "ni",
  "dominican republic": "do", haiti: "ht", jamaica: "jm",
  "trinidad and tobago": "tt", bahamas: "bs", barbados: "bb",
  iceland: "is", luxembourg: "lu", malta: "mt", cyprus: "cy",
  estonia: "ee", latvia: "lv", lithuania: "lt",
  croatia: "hr", "bosnia and herzegovina": "ba",
  "north macedonia": "mk", macedonia: "mk", montenegro: "me",
  albania: "al", kosovo: "xk", moldova: "md",
  belarus: "by", georgia: "ge", armenia: "am",
  azerbaijan: "az", kazakhstan: "kz", uzbekistan: "uz",
  turkmenistan: "tm", kyrgyzstan: "kg", tajikistan: "tj",
  mongolia: "mn", cambodia: "kh", laos: "la",
  brunei: "bn", "timor-leste": "tl", "east timor": "tl",
  "papua new guinea": "pg", fiji: "fj",
  oman: "om", bahrain: "bh",
  bhutan: "bt", maldives: "mv",
};

// GNews supported country codes
const GNEWS_SUPPORTED = new Set([
  "au", "br", "ca", "cn", "eg", "fr", "de", "gr", "hk", "in",
  "ie", "il", "it", "jp", "nl", "no", "pk", "pe", "ph", "pt",
  "ro", "ru", "sg", "es", "se", "ch", "tw", "ua", "gb", "us",
  "at", "ar", "bd", "be", "bg", "cz", "cu", "hu", "id", "kr",
  "my", "mx", "nz", "ng", "pl", "sa", "rs", "sk", "si", "za",
  "th", "tr", "ae", "ve", "co", "ke",
]);

// Simple in-memory cache
const cache = new Map();
const CACHE_TTL = 60 * 60 * 1000; // 1 hour

function getCacheKey(country, category, page) {
  return `${country}-${category}-${page}`;
}

// ─── GET /api/news/:country ────────────────────────────────────
app.get("/api/news/:country", async (req, res) => {
  const countryName = decodeURIComponent(req.params.country).toLowerCase().trim();
  const max = parseInt(req.query.max) || 20;
  const page = parseInt(req.query.page) || 1;
  const category = req.query.category || "general";
  const apiKey = process.env.GNEWS_API_KEY;

  const cacheKey = getCacheKey(countryName, category, page);
  const cachedData = cache.get(cacheKey);

  if (cachedData && (Date.now() - cachedData.timestamp < CACHE_TTL)) {
    console.log(`[Cache Hit] ${cacheKey}`);
    return res.json(cachedData.data);
  }

  try {
    if (!apiKey || apiKey === "your_gnews_api_key_here") {
      return res.status(500).json({
        error: "GNews API key not configured. Add your key to backend/.env",
      });
    }

    // Try to resolve the country code
    let countryCode = COUNTRY_CODES[countryName] || null;

    // If the input is already a 2-letter code, use it directly
    if (!countryCode && countryName.length === 2) {
      countryCode = countryName;
    }

    let articlesResponse = [];
    let totalArticlesCount = 0;

    // Strategy 1: If we have a supported country code, use the country param
    if (countryCode && GNEWS_SUPPORTED.has(countryCode)) {
      const url = `https://gnews.io/api/v4/top-headlines?country=${countryCode}${category !== "general" ? `&category=${category}` : ""}&lang=en&max=${max}&page=${page}&apikey=${apiKey}`;
      const response = await axios.get(url);
      articlesResponse = response.data.articles || [];
      totalArticlesCount = response.data.totalArticles || 0;
    }

    // Strategy 2: Search by country name (works for all countries)
    if (articlesResponse.length === 0) {
      // Get the display name for the country
      const searchName = countryName
        .split(" ")
        .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
        .join(" ");

      // For search, we combine name and category
      let query = `"${searchName}"`;
      if (category && category !== "general") {
        query += ` ${category}`;
      }
      
      const url = `https://gnews.io/api/v4/search?q=${encodeURIComponent(query)}&lang=en&max=${max}&page=${page}&apikey=${apiKey}`;
      const response = await axios.get(url);
      articlesResponse = response.data.articles || [];
      totalArticlesCount = response.data.totalArticles || 0;
    }

    const result = {
      country: countryName,
      countryCode: countryCode || "unknown",
      category: category,
      totalArticles: totalArticlesCount,
      articles: articlesResponse.map((a) => ({
        title: a.title,
        description: a.description,
        content: a.content,
        url: a.url,
        image: a.image,
        publishedAt: a.publishedAt,
        source: {
          name: a.source?.name || "Unknown",
          url: a.source?.url || "",
        },
      })),
    };

    // Store in cache
    cache.set(cacheKey, {
      timestamp: Date.now(),
      data: result
    });

    res.json(result);
  } catch (error) {
    const errorData = error.response?.data;
    console.error("GNews API Error:", errorData || error.message);

    // Specific mapping for rate limit errors which GNews sometimes masks as 403
    const isLimitError = error.response?.status === 429 || 
                         (error.response?.status === 403 && JSON.stringify(errorData).includes("limit"));

    if (isLimitError) {
      return res.status(429).json({
        error: "Daily request limit reached (100/day).",
        details: "GNews free tier allows 100 requests every 24 hours. Reset is at 00:00 UTC.",
        message: errorData?.errors?.[0] || "Rate limit exceeded"
      });
    }

    if (error.response?.status === 403) {
      return res.status(403).json({
        error: "Invalid GNews API key or Unauthorized. Please check your key in backend/.env",
        details: errorData || "Forbidden",
      });
    }

    res.status(500).json({
      error: "Failed to fetch news",
      message: error.message,
      details: errorData,
    });
  }
});

// Root route for Vercel
app.get("/", (req, res) => {
  res.send("GlobeNews API Backend is running. Access /api/health for status.");
});

// Health check
app.get("/api/health", (req, res) => {
  res.json({ status: "ok", timestamp: new Date().toISOString() });
});

app.listen(PORT, () => {
  console.log(`🌍 News API server running on http://localhost:${PORT}`);
});

// Export the Express API
module.exports = app;
