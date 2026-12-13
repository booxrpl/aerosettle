import { DecimalMoney } from "@/lib/decimal";
import {
  CurrencyExchangeQuoteRecord,
  PaymentCorridorSpec,
  SettlementRail,
} from "@/types/aerosettle";

/**
 * Institutional Reference Mid-Market FX Rates (1 USD = X Units of Currency)
 * Focused on Western Hemisphere (America, Bahamas, South America) + Global Aviation Hubs
 * XRP Reference Institutional Price: 1 XRP = $2.450000 USD
 */
export const USD_FX_RATES: Record<string, string> = {
  USD: "1.00000000",
  BSD: "1.00000000", // Bahamas (Bahamian Dollar)
  CAD: "1.38500000", // Canada
  MXN: "20.15000000", // Mexico
  BRL: "5.78400000", // Brazil
  COP: "4380.00000000", // Colombia
  CLP: "972.00000000", // Chile
  PEN: "3.76000000", // Peru
  ARS: "1015.00000000", // Argentina
  UYU: "42.80000000", // Uruguay
  DOP: "60.20000000", // Dominican Republic
  JMD: "157.50000000", // Jamaica
  BBD: "2.00000000", // Barbados
  TTD: "6.78000000", // Trinidad & Tobago
  EUR: "0.92450000",
  AED: "3.67250000",
  SGD: "1.34100000",
  GBP: "0.78900000",
  CHF: "0.88200000",
  JPY: "153.40000000",
  KZT: "495.00000000",
  XRP: "0.40816327", // 1 USD = 0.40816327 XRP (1 XRP = $2.45 USD)
  RLUSD: "1.00000000",
};

export const XRP_USD_PRICE = "2.450000";

/**
 * Profitable International FX Spreads (in basis points, 100 bps = 1.00%)
 * Transfer fees are $0.00 — AeroSettle monetizes purely on competitive, profitable FX spread.
 */
export const PROFITABLE_SPREAD_BPS: Record<string, number> = {
  USD: 0,
  BSD: 95, // 0.95% Bahamas international settlement spread
  CAD: 85, // 0.85%
  MXN: 110, // 1.10%
  BRL: 145, // 1.45% Brazil
  COP: 150, // 1.50% Colombia
  CLP: 140, // 1.40% Chile
  PEN: 155, // 1.55% Peru
  ARS: 185, // 1.85% Argentina
  UYU: 160, // 1.60% Uruguay
  DOP: 150, // 1.50% Dominican Republic
  JMD: 165, // 1.65% Jamaica
  BBD: 135, // 1.35% Barbados
  TTD: 145, // 1.45% Trinidad & Tobago
  EUR: 95, // 0.95%
  GBP: 95, // 0.95%
  CHF: 95, // 0.95%
  AED: 105, // 1.05%
  SGD: 105, // 1.05%
  JPY: 110, // 1.10%
  KZT: 185, // 1.85%
};

export function getProfitableSpreadBps(
  sourceCurrency: string,
  destinationCurrency: string,
  isInternationalOverride?: boolean,
  customSpreadsBps?: Record<string, number>
): number {
  const override =
    customSpreadsBps &&
    typeof customSpreadsBps[destinationCurrency] === "number"
      ? customSpreadsBps[destinationCurrency]
      : undefined;

  if (sourceCurrency === destinationCurrency && !isInternationalOverride) {
    return 0;
  }
  if (sourceCurrency === destinationCurrency && isInternationalOverride) {
    return override ?? (PROFITABLE_SPREAD_BPS[destinationCurrency] || 95);
  }
  return override ?? (PROFITABLE_SPREAD_BPS[destinationCurrency] ?? 125);
}

/**
 * Aviation International Settlement Corridors
 * Focused on Western Hemisphere (America, Bahamas, South America) + Key Global Hubs.
 * Zero transfer fees ($0.00); revenue captured via profitable FX spread.
 */
export const AVIATION_SETTLEMENT_CORRIDORS: PaymentCorridorSpec[] = [
  {
    id: "corridor-usd-bsd-nas",
    name: "US Hub (KMIA) → Nassau Bahamas FBO & Fuel Corridor (MYNN)",
    sourceCurrency: "USD",
    destinationCurrency: "BSD",
    originHub: "KMIA (Miami Int'l)",
    destinationHub: "MYNN (Nassau Lynden Pindling)",
    destinationCountry: "Bahamas",
    aviationUseCase: "Private Jet FBO Handling, Jet A-1 Fuel & Island Landing Fees",
    supported: true,
    xrplBridgeSupported: true,
    stablecoinSupported: true,
    traditionalRail: "SWIFT_GPI",
    xrplSpreadBps: 95,
    traditionalSpreadBps: 195,
    xrplEstimatedSec: 8,
    traditionalEstimatedSec: 86400,
    xrplFixedFeeUsd: "0.00",
    traditionalFixedFeeUsd: "0.00",
    liquidityProvider: "Bahamas & Caribbean XRPL Liquidity Desk",
    offRampRailName: "Bahamas Clearing Bank Instant BSD Payout",
    regulatoryNote:
      "$0 transfer fee via XRPL Auto-Bridge (USD/RLUSD → XRP → BSD) with 0.95% profitable FX spread.",
  },
  {
    id: "corridor-usd-brl-gru",
    name: "US Hub (KMIA) → São Paulo Brazil Ground & Ramp Corridor (SBGR)",
    sourceCurrency: "USD",
    destinationCurrency: "BRL",
    originHub: "KMIA (Miami Int'l)",
    destinationHub: "SBGR (São Paulo Guarulhos)",
    destinationCountry: "Brazil",
    aviationUseCase: "Ground Handling, De-Icing, Catering & Landing Fees",
    supported: true,
    xrplBridgeSupported: true,
    stablecoinSupported: false,
    traditionalRail: "SWIFT_GPI",
    xrplSpreadBps: 145,
    traditionalSpreadBps: 245,
    xrplEstimatedSec: 18,
    traditionalEstimatedSec: 172800,
    xrplFixedFeeUsd: "0.00",
    traditionalFixedFeeUsd: "0.00",
    liquidityProvider: "BACEN-Authorized eFX & Digital Settlement Institution",
    offRampRailName: "Brazil PIX Institutional / STR TED",
    regulatoryNote:
      "$0 transfer fee via XRPL Bridge + BACEN PIX instant payout (1.45% profitable BRL spread).",
  },
  {
    id: "corridor-usd-cop-bog",
    name: "US Hub (KMIA) → Bogotá Colombia Fuel & Ramp Corridor (SKBO)",
    sourceCurrency: "USD",
    destinationCurrency: "COP",
    originHub: "KMIA (Miami Int'l)",
    destinationHub: "SKBO (Bogotá El Dorado)",
    destinationCountry: "Colombia",
    aviationUseCase: "Jet Fuel Uplift, Cargo Handling & Overflight Charges",
    supported: true,
    xrplBridgeSupported: true,
    stablecoinSupported: true,
    traditionalRail: "SWIFT_GPI",
    xrplSpreadBps: 150,
    traditionalSpreadBps: 260,
    xrplEstimatedSec: 14,
    traditionalEstimatedSec: 86400,
    xrplFixedFeeUsd: "0.00",
    traditionalFixedFeeUsd: "0.00",
    liquidityProvider: "Andean Regulated XRPL Settlement Desk",
    offRampRailName: "Colombia PSE / Transfiya Instant Payout",
    regulatoryNote:
      "$0 transfer fee via XRPL Auto-Bridge to Colombia local bank rail (1.50% profitable COP spread).",
  },
  {
    id: "corridor-usd-clp-scl",
    name: "US Hub (KLAX) → Santiago Chile MRO & Cargo Corridor (SCEL)",
    sourceCurrency: "USD",
    destinationCurrency: "CLP",
    originHub: "KLAX (Los Angeles)",
    destinationHub: "SCEL (Santiago Arturo Merino Benítez)",
    destinationCountry: "Chile",
    aviationUseCase: "Line Maintenance, MRO Spares & Widebody Ramp Handling",
    supported: true,
    xrplBridgeSupported: true,
    stablecoinSupported: true,
    traditionalRail: "SWIFT_GPI",
    xrplSpreadBps: 140,
    traditionalSpreadBps: 230,
    xrplEstimatedSec: 15,
    traditionalEstimatedSec: 86400,
    xrplFixedFeeUsd: "0.00",
    traditionalFixedFeeUsd: "0.00",
    liquidityProvider: "Southern Cone XRPL Liquidity Partner",
    offRampRailName: "Chile TEF Instant Interbank Payout",
    regulatoryNote:
      "$0 transfer fee via XRPL Auto-Bridge to Chile TEF (1.40% profitable CLP spread).",
  },
  {
    id: "corridor-usd-pen-lim",
    name: "US Hub (KMIA) → Lima Peru Aviation Cargo Corridor (SPJC)",
    sourceCurrency: "USD",
    destinationCurrency: "PEN",
    originHub: "KMIA (Miami Int'l)",
    destinationHub: "SPJC (Lima Jorge Chávez)",
    destinationCountry: "Peru",
    aviationUseCase: "Cargo Charter Handling, Catering & Airport Fees",
    supported: true,
    xrplBridgeSupported: true,
    stablecoinSupported: true,
    traditionalRail: "SWIFT_GPI",
    xrplSpreadBps: 155,
    traditionalSpreadBps: 250,
    xrplEstimatedSec: 16,
    traditionalEstimatedSec: 86400,
    xrplFixedFeeUsd: "0.00",
    traditionalFixedFeeUsd: "0.00",
    liquidityProvider: "Lima Regulated Digital Settlement Partner",
    offRampRailName: "Peru CCE Instant Interbank Transfer",
    regulatoryNote:
      "$0 transfer fee via XRPL Bridge to Peru CCE instant rail (1.55% profitable PEN spread).",
  },
  {
    id: "corridor-usd-ars-eze",
    name: "US Hub (KMIA) → Buenos Aires Argentina Flight Support (SAEZ)",
    sourceCurrency: "USD",
    destinationCurrency: "ARS",
    originHub: "KMIA (Miami Int'l)",
    destinationHub: "SAEZ (Buenos Aires Ezeiza)",
    destinationCountry: "Argentina",
    aviationUseCase: "Flight Dispatch, Crew Logistics & Ground Support",
    supported: true,
    xrplBridgeSupported: true,
    stablecoinSupported: true,
    traditionalRail: "SWIFT_GPI",
    xrplSpreadBps: 185,
    traditionalSpreadBps: 320,
    xrplEstimatedSec: 18,
    traditionalEstimatedSec: 172800,
    xrplFixedFeeUsd: "0.00",
    traditionalFixedFeeUsd: "0.00",
    liquidityProvider: "LATAM Regulated FX & Digital Asset Desk",
    offRampRailName: "Argentina DEBIN / CBU Instant Transfer",
    regulatoryNote:
      "$0 transfer fee via XRPL Auto-Bridge (1.85% profitable ARS spread).",
  },
  {
    id: "corridor-usd-mxn-mex",
    name: "US Hub (KDFW) → Mexico City Aviation Fuel & Ramp (MMMX)",
    sourceCurrency: "USD",
    destinationCurrency: "MXN",
    originHub: "KDFW (Dallas/Fort Worth)",
    destinationHub: "MMMX (Mexico City Int'l)",
    destinationCountry: "Mexico",
    aviationUseCase: "Cross-Border Jet Fuel & Ground Operations",
    supported: true,
    xrplBridgeSupported: true,
    stablecoinSupported: true,
    traditionalRail: "SWIFT_GPI",
    xrplSpreadBps: 110,
    traditionalSpreadBps: 210,
    xrplEstimatedSec: 10,
    traditionalEstimatedSec: 43200,
    xrplFixedFeeUsd: "0.00",
    traditionalFixedFeeUsd: "0.00",
    liquidityProvider: "North America XRPL Liquidity Partner",
    offRampRailName: "Mexico SPEI (24/7 Instant Domestic Payout)",
    regulatoryNote:
      "$0 transfer fee via XRPL Bridge → Mexico SPEI in ~10s (1.10% profitable MXN spread).",
  },
  {
    id: "corridor-usd-aed-dxb",
    name: "US Hub (KJFK) → Dubai Aviation Fuel Corridor (OMDB)",
    sourceCurrency: "USD",
    destinationCurrency: "AED",
    originHub: "KJFK (New York)",
    destinationHub: "OMDB (Dubai Int'l)",
    destinationCountry: "United Arab Emirates",
    aviationUseCase: "Jet A-1 Fuel Uplift & Into-Plane Hydrant Services",
    supported: true,
    xrplBridgeSupported: true,
    stablecoinSupported: true,
    traditionalRail: "SWIFT_GPI",
    xrplSpreadBps: 105,
    traditionalSpreadBps: 195,
    xrplEstimatedSec: 18,
    traditionalEstimatedSec: 86400,
    xrplFixedFeeUsd: "0.00",
    traditionalFixedFeeUsd: "0.00",
    liquidityProvider: "MENA Regulated Digital Asset Desk (VARA/ADGM Licensed LP)",
    offRampRailName: "UAEFTS (Central Bank of UAE Instant Domestic Payout)",
    regulatoryNote:
      "$0 transfer fee via XRPL Bridge → UAEFTS (1.05% profitable AED spread).",
  },
  {
    id: "corridor-usd-eur-fra",
    name: "US Hub (KJFK) → Frankfurt MRO & Heavy Overhaul Corridor (EDDF)",
    sourceCurrency: "USD",
    destinationCurrency: "EUR",
    originHub: "KJFK (New York)",
    destinationHub: "EDDF (Frankfurt Main)",
    destinationCountry: "Germany",
    aviationUseCase: "Airframe C/D-Check MRO & Engine Overhaul Reserves",
    supported: true,
    xrplBridgeSupported: true,
    stablecoinSupported: true,
    traditionalRail: "SEPA_INSTANT",
    xrplSpreadBps: 95,
    traditionalSpreadBps: 175,
    xrplEstimatedSec: 12,
    traditionalEstimatedSec: 43200,
    xrplFixedFeeUsd: "0.00",
    traditionalFixedFeeUsd: "0.00",
    liquidityProvider: "Frankfurt MiCA-Compliant Institutional Liquidity Venue",
    offRampRailName: "SEPA Instant Credit Transfer (RT1 / TIPS)",
    regulatoryNote:
      "$0 transfer fee via XRPL Bridge → SEPA Instant (0.95% profitable EUR spread).",
  },
  {
    id: "corridor-usd-sgd-sin",
    name: "US Hub (KLAX) → Singapore Avionics & AOG Parts Corridor (WSSS)",
    sourceCurrency: "USD",
    destinationCurrency: "SGD",
    originHub: "KLAX (Los Angeles)",
    destinationHub: "WSSS (Singapore Changi)",
    destinationCountry: "Singapore",
    aviationUseCase: "AOG Rotable Components, Avionics & APU Spare Parts",
    supported: true,
    xrplBridgeSupported: true,
    stablecoinSupported: true,
    traditionalRail: "SWIFT_GPI",
    xrplSpreadBps: 105,
    traditionalSpreadBps: 195,
    xrplEstimatedSec: 14,
    traditionalEstimatedSec: 72000,
    xrplFixedFeeUsd: "0.00",
    traditionalFixedFeeUsd: "0.00",
    liquidityProvider: "MAS Major Payment Institution (MPI) Liquidity Partner",
    offRampRailName: "Singapore FAST (Fast And Secure Transfers)",
    regulatoryNote:
      "$0 transfer fee via XRPL Bridge → Singapore FAST (1.05% profitable SGD spread).",
  },
  {
    id: "corridor-usd-kzt-ala",
    name: "US Hub (KJFK) → Almaty Tech Stop Corridor (UAAA) [UNSUPPORTED ON XRPL]",
    sourceCurrency: "USD",
    destinationCurrency: "KZT",
    originHub: "KJFK (New York)",
    destinationHub: "UAAA (Almaty Int'l)",
    destinationCountry: "Kazakhstan",
    aviationUseCase: "Polar Cargo Tech-Stop Overflight & Refueling",
    supported: false,
    xrplBridgeSupported: false,
    stablecoinSupported: false,
    traditionalRail: "SWIFT_GPI",
    xrplSpreadBps: 0,
    traditionalSpreadBps: 185,
    xrplEstimatedSec: 0,
    traditionalEstimatedSec: 259200,
    xrplFixedFeeUsd: "0.00",
    traditionalFixedFeeUsd: "0.00",
    liquidityProvider: "No Active Regulated XRPL/KZT Off-Ramp Partner",
    offRampRailName: "Traditional Correspondent Bank SWIFT Only",
    regulatoryNote:
      "Corridor Not Supported on XRPL Bridge: Routes via traditional SWIFT correspondent banking with $0 fee and 1.85% FX spread.",
  },
];

export function convertCurrencyAmount(
  amountStr: string,
  fromCurrency: string,
  toCurrency: string
): {
  midRate: string;
  convertedAmount: string;
  usdEquivalent: string;
} {
  const amount = DecimalMoney.fromString(amountStr);
  const fromPerUsd = Number(USD_FX_RATES[fromCurrency] || "1.0");
  const toPerUsd = Number(USD_FX_RATES[toCurrency] || "1.0");

  const usdRatio = 1 / fromPerUsd;
  const crossRate = toPerUsd / fromPerUsd;

  const usdEq = amount.multiplyByRate(usdRatio.toFixed(8));
  const converted = amount.multiplyByRate(crossRate.toFixed(8));

  return {
    midRate: crossRate.toFixed(8),
    convertedAmount: converted.toFixed(2),
    usdEquivalent: usdEq.toFixed(2),
  };
}

/**
 * Generates a $0 transfer-fee international quote with a profitable FX spread
 * across all nations (focused on Bahamas, America, South America, and global hubs).
 */
export function generateModularPaymentQuote(params: {
  sourceCurrency: string;
  destinationCurrency: string;
  sourceAmount: string;
  settlementRail: SettlementRail;
  isInternational?: boolean;
  customSpreadsBps?: Record<string, number>;
}): CurrencyExchangeQuoteRecord {
  const {
    sourceCurrency,
    destinationCurrency,
    sourceAmount,
    settlementRail,
    isInternational,
    customSpreadsBps,
  } = params;

  const corridor = AVIATION_SETTLEMENT_CORRIDORS.find(
    (c) =>
      c.sourceCurrency === sourceCurrency &&
      c.destinationCurrency === destinationCurrency
  );

  const baseConversion = convertCurrencyAmount(
    sourceAmount,
    sourceCurrency,
    destinationCurrency
  );
  const midRateNum = Number(baseConversion.midRate);

  const hasCustomOverride =
    customSpreadsBps &&
    typeof customSpreadsBps[destinationCurrency] === "number";

  let spreadBps = getProfitableSpreadBps(
    sourceCurrency,
    destinationCurrency,
    isInternational,
    customSpreadsBps
  );
  const networkFeeUsd = "0.00"; // $0 transfer fee to customer; ledger cost absorbed in spread
  const platformFeeUsd = "0.00"; // $0 transfer fee
  let estimatedTimeSec = 12;
  let providerName = "AeroSettle XRPL Auto-Bridge";
  let bridgeAsset: "XRP" | "RLUSD" | null = null;
  let offRampPartner =
    corridor?.offRampRailName ||
    "Regulated Local Domestic Real-Time Payment Rail";
  let corridorSupported = true;
  let corridorNotes =
    corridor?.regulatoryNote ||
    "$0 transfer fee via XRPL Auto-Bridge with competitive international FX spread.";

  if (settlementRail === "XRPL_BRIDGE") {
    bridgeAsset = "XRP";
    spreadBps = hasCustomOverride
      ? spreadBps
      : corridor?.xrplSpreadBps || spreadBps;
    estimatedTimeSec = corridor ? corridor.xrplEstimatedSec : 12;
    providerName =
      corridor?.liquidityProvider ||
      "XRPL On-Demand Liquidity (ODL) Auto-Bridge";
    if (corridor && !corridor.xrplBridgeSupported) {
      corridorSupported = false;
    }
  } else if (settlementRail === "RLUSD_STABLECOIN") {
    bridgeAsset = "RLUSD";
    spreadBps = hasCustomOverride
      ? spreadBps
      : corridor?.xrplSpreadBps || spreadBps;
    estimatedTimeSec = 10;
    providerName = "Ripple RLUSD Regulated Stablecoin Rail";
    if (corridor && !corridor.stablecoinSupported) {
      corridorSupported = false;
      corridorNotes =
        "RLUSD direct local bank off-ramp is not enabled in this jurisdiction; select XRPL Bridge or Bank Wire.";
    }
  } else {
    bridgeAsset = null;
    spreadBps = corridor
      ? Math.max(spreadBps, corridor.traditionalSpreadBps)
      : Math.max(spreadBps, 145);
    estimatedTimeSec =
      settlementRail === "SEPA_INSTANT"
        ? 600
        : settlementRail === "FEDWIRE"
          ? 7200
          : corridor?.traditionalEstimatedSec || 86400;
    providerName =
      settlementRail === "SWIFT_GPI"
        ? "Correspondent Banking Network (SWIFT gpi)"
        : settlementRail === "SEPA_INSTANT"
          ? "European Banking Clearing (SEPA Instant)"
          : "Federal Reserve Wire Network (Fedwire)";
    offRampPartner = "Direct Correspondent Bank Credit";
  }

  const appliedRateNum =
    spreadBps === 0 ? midRateNum : midRateNum * (1 - spreadBps / 10000);

  const srcMoney = DecimalMoney.fromString(sourceAmount);
  const destMoney = srcMoney.multiplyByRate(appliedRateNum.toFixed(8));
  const netFeeMoney = DecimalMoney.fromString(networkFeeUsd);
  const platFeeMoney = DecimalMoney.fromString(platformFeeUsd);
  const totalFeeMoney = netFeeMoney.add(platFeeMoney);

  const usdEqMoney = DecimalMoney.fromString(baseConversion.usdEquivalent);
  const spreadRevenueMoney = usdEqMoney.multiplyByBps(spreadBps);
  const xrpUnits = usdEqMoney.multiplyByRate((1 / 2.45).toFixed(8));

  return {
    id: `qt_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    quoteReference: `QTE-${new Date().toISOString().slice(0, 10).replace(/-/g, "")}-${Math.floor(1000 + Math.random() * 9000)}`,
    providerName,
    settlementRail,
    sourceCurrency,
    destinationCurrency,
    sourceAmount: srcMoney.toFixed(2),
    destinationAmount: destMoney.toFixed(2),
    midMarketRate: midRateNum.toFixed(6),
    appliedRate: appliedRateNum.toFixed(6),
    bridgeAsset,
    bridgeRateXrpSource:
      bridgeAsset === "XRP"
        ? (Number(USD_FX_RATES[sourceCurrency] || 1) * 2.45).toFixed(6)
        : undefined,
    bridgeRateXrpDest:
      bridgeAsset === "XRP"
        ? (Number(USD_FX_RATES[destinationCurrency] || 1) * 2.45).toFixed(6)
        : undefined,
    bridgeXrpUnits: bridgeAsset === "XRP" ? xrpUnits.toFixed(6) : undefined,
    networkFeeUsd: netFeeMoney.toFixed(2),
    platformFeeUsd: platFeeMoney.toFixed(2),
    totalFeeUsd: totalFeeMoney.toFixed(2),
    corridorSpreadBps: spreadBps,
    spreadRevenueUsd: spreadRevenueMoney.toFixed(2),
    xrplPathSummary:
      bridgeAsset !== null
        ? `XRPL Auto-Bridge (${sourceCurrency} → ${bridgeAsset} → ${destinationCurrency})`
        : `${providerName} (${sourceCurrency} → ${destinationCurrency})`,
    estimatedTimeSec,
    offRampPartner,
    corridorSupported,
    corridorNotes,
    expiresAt: new Date(Date.now() + 5 * 60 * 1000).toISOString(),
    createdAt: new Date().toISOString(),
  };
}
