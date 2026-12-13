import assert from "assert";
import { NextRequest } from "next/server";
import { DecimalMoney, formatDecimalCurrency } from "../src/lib/decimal";
import {
  deriveAddressFromFamilySeed,
  generateXrplEd25519Wallet,
} from "../src/lib/xrpl-wallet";
import { SESSION_COOKIE_NAME } from "../src/lib/auth";
import {
  buildXrplSettlementRecord,
  encodeXrplAviationMemoHex,
  fetchXrplAccountBalance,
  isValidXrplClassicAddress,
  verifyXrplTransactionOnLedger,
} from "../src/services/xrpl-service";
import { generateModularPaymentQuote } from "../src/services/payment-rails";
import {
  appendAuditLog,
  createInitialSeedDatabase,
  loadDatabase,
} from "../src/db/store";
import { POST as postRegister } from "../src/app/api/auth/register/route";
import { POST as postLogin } from "../src/app/api/auth/login/route";
import { GET as getSession } from "../src/app/api/auth/session/route";
import { POST as postConfirmSeed } from "../src/app/api/auth/confirm-seed/route";
import {
  GET as getPlatform,
  POST as postPlatform,
} from "../src/app/api/platform/route";
import { GET as getXrpl, POST as postXrpl } from "../src/app/api/xrpl/route";
import {
  GET as getCoinbase,
  POST as postCoinbase,
} from "../src/app/api/coinbase/route";
import {
  GET as getAdmin,
  POST as postAdmin,
} from "../src/app/api/admin/route";

function extractSessionCookieHeader(res: Response): string {
  const cookie = res.headers.get("set-cookie") || "";
  const match = cookie.match(new RegExp(`${SESSION_COOKIE_NAME}=([^;]+)`));
  assert.ok(match && match[1], "Expected session cookie to be set");
  return `${SESSION_COOKIE_NAME}=${match[1]}`;
}

function authedReq(
  url: string,
  cookieHeader: string,
  init?: { method?: string; body?: unknown }
): NextRequest {
  return new NextRequest(url, {
    method: init?.method || "GET",
    headers: {
      cookie: cookieHeader,
      ...(init?.body ? { "content-type": "application/json" } : {}),
    },
    body: init?.body ? JSON.stringify(init.body) : undefined,
  });
}

async function runAcceptanceSuite() {
  console.log("=== AEROSETTLE MULTI-TENANT & XRPL ACCEPTANCE SUITE ===");

  // 1. Precise Decimal Arithmetic
  const a = DecimalMoney.fromString("0.100000");
  const b = DecimalMoney.fromString("0.200000");
  assert.strictEqual(a.add(b).toDatabaseDecimal(), "0.300000");
  const fuelLineTotal = DecimalMoney.fromString("3.200000").multiplyByQuantity("160000");
  assert.strictEqual(fuelLineTotal.toFixed(2), "512000.00");
  assert.strictEqual(
    formatDecimalCurrency("512000.00", "AED"),
    "AED 512,000.00"
  );
  console.log("✔ [1/9] Precise fixed-point DecimalMoney arithmetic verified.");

  // 2. Non-Custodial XRPL Ed25519 Family Seed & Address Derivation
  const vector = deriveAddressFromFamilySeed("sEdSKaCy2JT7JaM7v95H9SxkhP9wS2r");
  assert.strictEqual(vector.classicAddress, "rLUEXYuLiQptky37CqLcm9USQpPiz5rkpD");
  assert.strictEqual(
    vector.publicKey,
    "ED01FA53FA5A7E77798F882ECE20B1ABC00BB358A9E55A202D0D0676BD0CE37A63"
  );

  const generated = generateXrplEd25519Wallet();
  assert.ok(generated.familySeed.startsWith("sEd"));
  assert.strictEqual(isValidXrplClassicAddress(generated.classicAddress), true);
  const rederived = deriveAddressFromFamilySeed(generated.familySeed);
  assert.strictEqual(rederived.classicAddress, generated.classicAddress);
  console.log(
    "✔ [2/9] Non-custodial XRPL Ed25519 family seed & r-address cryptography verified."
  );

  // 3. XRPL Service Layer & Simulation Isolation
  const memo = encodeXrplAviationMemoHex({
    paymentReference: "PAY-2026-90999",
    invoiceNumber: "INV-DXB-2026-8841",
    aircraftTailNumber: "N789AS",
    airportIcao: "OMDB",
  });
  assert.ok(memo.MemoData.length > 20);

  const simRecord = buildXrplSettlementRecord({
    walletId: "wal_xrpl_primary_01",
    network: "SIMULATION_SANDBOX",
    sourceAddress: generated.classicAddress,
    destinationAddress: "rPT1Sjq2YGrBMTttX4GZHjKu9dyfzbpAYe",
    destinationTag: 971001,
    xrpAmountDecimal: "60682.681633",
    deliveredCurrency: "AED",
    deliveredValue: "546000.00",
    paymentReference: "PAY-2026-90999",
    invoiceNumber: "INV-DXB-2026-8841",
    aircraftTailNumber: "N789AS",
    airportIcao: "OMDB",
  });
  assert.strictEqual(simRecord.txHash, null);
  assert.ok(simRecord.simulationTraceId?.startsWith("SIM-XRPL-"));
  const simVerify = await verifyXrplTransactionOnLedger(
    simRecord.simulationTraceId!,
    "SIMULATION_SANDBOX"
  );
  assert.strictEqual(simVerify.verifiedOnChain, false);

  const balanceInfo = await fetchXrplAccountBalance(
    "rPT1Sjq2YGrBMTttX4GZHjKu9dyfzbpAYe",
    "SIMULATION_SANDBOX",
    "1425000000000"
  );
  assert.strictEqual(balanceInfo.xrpBalanceDecimal, "1425000.000000");
  console.log("✔ [3/9] XRPL Service Layer & Simulation Isolation verified.");

  // 4. Modular Payment Rails & Corridor Constraints
  const bsdQuote = generateModularPaymentQuote({
    sourceCurrency: "USD",
    destinationCurrency: "BSD",
    sourceAmount: "10000.00",
    settlementRail: "XRPL_BRIDGE",
  });
  assert.strictEqual(bsdQuote.totalFeeUsd, "0.00");
  assert.strictEqual(bsdQuote.corridorSpreadBps, 95);
  assert.strictEqual(bsdQuote.spreadRevenueUsd, "95.00");

  const unsupportedKztQuote = generateModularPaymentQuote({
    sourceCurrency: "USD",
    destinationCurrency: "KZT",
    sourceAmount: "50000.00",
    settlementRail: "XRPL_BRIDGE",
  });
  assert.strictEqual(unsupportedKztQuote.corridorSupported, false);
  console.log("✔ [4/9] Modular Payment Rails & Corridor Constraints verified.");

  // 5. Multi-Tenant Seed Segregation & Hash-Chained Audit Trail
  const seedDb = createInitialSeedDatabase();
  assert.strictEqual(
    seedDb.accounts.some((acc) => acc.tenantType === "ADMIN"),
    true
  );
  assert.strictEqual(
    seedDb.accounts.some((acc) => acc.tenantType === "CUSTOMER"),
    true
  );
  const prevHash = seedDb.auditLogs[0].integrityHash;
  const newLog = appendAuditLog(seedDb, {
    action: "TEST_AUDIT_EVENT",
    entityType: "PAYMENT",
    entityId: "pay_test_99",
    summary: "Verified cryptographic hash chain integrity.",
  });
  assert.notStrictEqual(newLog.integrityHash, prevHash);
  console.log("✔ [5/9] Multi-Tenant Seed Segregation & Hash-Chained Audit Trail verified.");

  // 6. Mandatory Login Gate (Unauthenticated requests MUST return 401)
  assert.strictEqual(
    (await getPlatform(new NextRequest("http://localhost:3070/api/platform"))).status,
    401
  );
  assert.strictEqual(
    (await getCoinbase(new NextRequest("http://localhost:3070/api/coinbase"))).status,
    401
  );
  assert.strictEqual(
    (await getXrpl(new NextRequest("http://localhost:3070/api/xrpl"))).status,
    401
  );
  assert.strictEqual(
    (await getAdmin(new NextRequest("http://localhost:3070/api/admin"))).status,
    401
  );
  console.log("✔ [6/9] Mandatory Login Gate (401 on unauthenticated APIs) verified.");

  // Reset demo state via Admin first so test run is clean
  const adminLoginRes = await postLogin(
    new NextRequest("http://localhost:3070/api/auth/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        email: "admin@aerosettle.io",
        password: "AeroAdmin2026!",
      }),
    })
  );
  assert.strictEqual(adminLoginRes.status, 200);
  const adminCookie = extractSessionCookieHeader(adminLoginRes);
  await postAdmin(
    authedReq("http://localhost:3070/api/admin", adminCookie, {
      method: "POST",
      body: { action: "RESET_DEMO_DATA" },
    })
  );

  // 7. Customer Registration + Strictly Non-Custodial Family Seed + Tenant Isolation
  const uniqueEmail = `pilot_${Date.now()}@bahamasjet.demo`;
  const regRes = await postRegister(
    new NextRequest("http://localhost:3070/api/auth/register", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        email: uniqueEmail,
        password: "PilotUser2026!",
        fullName: "Jordan Blake",
        companyName: "Bahamas Jet Charter",
        payTag: `@bahamasjet_${Date.now().toString().slice(-4)}`,
        homeAirportIcao: "MYNN",
        defaultCurrency: "BSD",
        tenantType: "ADMIN", // Attempt privilege escalation -> MUST be ignored!
      }),
    })
  );
  assert.strictEqual(regRes.status, 201);
  const regJson = await regRes.json();
  assert.strictEqual(regJson.user.tenantType, "CUSTOMER");
  assert.strictEqual(regJson.user.operatingBalanceUsd, "0.00");
  assert.ok(regJson.oneTimeWalletSecret.familySeed.startsWith("sEd"));
  assert.strictEqual(
    isValidXrplClassicAddress(regJson.oneTimeWalletSecret.classicAddress),
    true
  );

  // Assert family seed is NEVER persisted anywhere in the server database!
  const dbSnapshot = JSON.stringify(loadDatabase());
  assert.strictEqual(
    dbSnapshot.includes(regJson.oneTimeWalletSecret.familySeed),
    false,
    "Family seed must NEVER be stored on the server!"
  );

  const custCookie = extractSessionCookieHeader(regRes);
  const sessionCheck = await getSession(
    authedReq("http://localhost:3070/api/auth/session", custCookie)
  );
  const sessionJson = await sessionCheck.json();
  assert.strictEqual(sessionJson.authenticated, true);
  assert.strictEqual(sessionJson.user.id, regJson.user.id);

  // Confirm seed backup
  const confirmRes = await postConfirmSeed(
    authedReq("http://localhost:3070/api/auth/confirm-seed", custCookie, {
      method: "POST",
    })
  );
  assert.strictEqual(confirmRes.status, 200);
  const confirmJson = await confirmRes.json();
  assert.ok(confirmJson.user.wallet.seedBackupConfirmedAt);

  // Customer MUST get 403 on /api/admin
  const custAdminAttempt = await getAdmin(
    authedReq("http://localhost:3070/api/admin", custCookie)
  );
  assert.strictEqual(custAdminAttempt.status, 403);

  // Customer MUST see isolated $0.00 balance, 0 transactions, and NO spread profit fields
  const custPlatformRes = await getPlatform(
    authedReq("http://localhost:3070/api/platform", custCookie)
  );
  const custPlatformJson = await custPlatformRes.json();
  assert.strictEqual(custPlatformJson.kpis.operatingBalanceUsd, "0.00");
  assert.strictEqual(custPlatformJson.transactions.length, 0);
  assert.strictEqual(custPlatformJson.kpis.totalSpreadRevenueUsd, undefined);
  console.log(
    "✔ [7/9] Customer registration, non-custodial seed isolation, & tenant privacy verified."
  );

  // 8. Customer Financial Flow: Deposit -> International BSD Send -> P2P Send -> XRPL RPC -> Request Approval
  // Attempting to send $100 with $0 balance must fail
  const overdrawRes = await postPlatform(
    authedReq("http://localhost:3070/api/platform", custCookie, {
      method: "POST",
      body: {
        action: "CREATE_PAYMENT",
        beneficiaryId: "ben_bahamas_fbo_07",
        sourceCurrency: "USD",
        destinationCurrency: "BSD",
        sourceAmount: "100.00",
        settlementRail: "XRPL_BRIDGE",
      },
    })
  );
  assert.strictEqual(overdrawRes.status, 400);

  // Deposit $20,000 via Coinbase Business
  const depRes = await postCoinbase(
    authedReq("http://localhost:3070/api/coinbase", custCookie, {
      method: "POST",
      body: {
        action: "RECORD_COINBASE_TRANSFER",
        flow: "DEPOSIT",
        amountUsd: "20000.00",
        paymentMethod: "Bank Transfer (ACH)",
      },
    })
  );
  assert.strictEqual(depRes.status, 200);
  const depJson = await depRes.json();
  assert.strictEqual(depJson.availableBalance, "20000.00");

  // Send $10,000 to Nassau Bahamas (BSD, 95 bps -> $95.00 company spread profit)
  const bsdPayRes = await postPlatform(
    authedReq("http://localhost:3070/api/platform", custCookie, {
      method: "POST",
      body: {
        action: "CREATE_PAYMENT",
        beneficiaryId: "ben_bahamas_fbo_07",
        sourceCurrency: "USD",
        destinationCurrency: "BSD",
        sourceAmount: "10000.00",
        settlementRail: "XRPL_BRIDGE",
        forceImmediateAuthorizedExecution: true,
      },
    })
  );
  assert.strictEqual(bsdPayRes.status, 200);
  const bsdPayJson = await bsdPayRes.json();
  assert.strictEqual(bsdPayJson.quote.spreadRevenueUsd, undefined);

  // P2P transfer $2,500 to @atlasglobal
  const p2pRes = await postPlatform(
    authedReq("http://localhost:3070/api/platform", custCookie, {
      method: "POST",
      body: {
        action: "CREATE_PAYMENT",
        recipientUserId: "acc_cust_atlas_01",
        sourceCurrency: "USD",
        destinationCurrency: "USD",
        sourceAmount: "2500.00",
        settlementRail: "XRPL_BRIDGE",
      },
    })
  );
  assert.strictEqual(p2pRes.status, 200);

  const afterCustRes = await getPlatform(
    authedReq("http://localhost:3070/api/platform", custCookie)
  );
  const afterCustJson = await afterCustRes.json();
  assert.strictEqual(afterCustJson.kpis.operatingBalanceUsd, "7500.00");
  assert.strictEqual(afterCustJson.transactions[0].spreadRevenueUsd, undefined);

  // XRPL Pathfinding & Verify
  const xrplPathRes = await postXrpl(
    authedReq("http://localhost:3070/api/xrpl", custCookie, {
      method: "POST",
      body: {
        action: "FIND_PATHS",
        amountUsd: "10000.00",
        destinationCurrency: "BSD",
      },
    })
  );
  assert.strictEqual(xrplPathRes.status, 200);
  console.log(
    "✔ [8/9] Customer Deposit, International Settlement, P2P Transfer & XRPL RPC verified."
  );

  // 9. Admin Analytics, Live Spread Override & Account Suspension
  const adminGetRes = await getAdmin(
    authedReq("http://localhost:3070/api/admin", adminCookie)
  );
  assert.strictEqual(adminGetRes.status, 200);
  const adminJson = await adminGetRes.json();
  assert.ok(Number(adminJson.summary.totalSpreadProfitUsd) >= 95);
  const custProfitRow = adminJson.profitByCustomer.find(
    (c: { accountId: string }) => c.accountId === regJson.user.id
  );
  assert.ok(custProfitRow);
  assert.strictEqual(custProfitRow.spreadProfitUsd, "95.00");

  // Update BSD spread to 120 bps
  const updateSpreadRes = await postAdmin(
    authedReq("http://localhost:3070/api/admin", adminCookie, {
      method: "POST",
      body: { action: "UPDATE_SPREAD_BPS", currency: "BSD", spreadBps: 120 },
    })
  );
  assert.strictEqual(updateSpreadRes.status, 200);

  const newQuoteRes = await postPlatform(
    authedReq("http://localhost:3070/api/platform", adminCookie, {
      method: "POST",
      body: {
        action: "CREATE_QUOTE",
        sourceCurrency: "USD",
        destinationCurrency: "BSD",
        sourceAmount: "10000.00",
        settlementRail: "XRPL_BRIDGE",
        isInternational: true,
      },
    })
  );
  const newQuoteJson = await newQuoteRes.json();
  assert.strictEqual(newQuoteJson.quote.corridorSpreadBps, 120);
  assert.strictEqual(newQuoteJson.quote.spreadRevenueUsd, "120.00");

  // Suspend customer -> login must return 403 and session API must return 401
  const suspendRes = await postAdmin(
    authedReq("http://localhost:3070/api/admin", adminCookie, {
      method: "POST",
      body: {
        action: "UPDATE_ACCOUNT_STATUS",
        accountId: regJson.user.id,
        status: "SUSPENDED",
      },
    })
  );
  assert.strictEqual(suspendRes.status, 200);

  const suspendedLoginRes = await postLogin(
    new NextRequest("http://localhost:3070/api/auth/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        email: uniqueEmail,
        password: "PilotUser2026!",
      }),
    })
  );
  assert.strictEqual(suspendedLoginRes.status, 403);

  const suspendedApiRes = await getPlatform(
    authedReq("http://localhost:3070/api/platform", custCookie)
  );
  assert.strictEqual(suspendedApiRes.status, 401);

  // Restore clean demo state
  await postAdmin(
    authedReq("http://localhost:3070/api/admin", adminCookie, {
      method: "POST",
      body: { action: "RESET_DEMO_DATA" },
    })
  );

  console.log(
    "✔ [9/9] Admin Spread Analytics, Live Spread Pricing & Account Governance verified.\n=== ALL 9 ACCEPTANCE & MULTI-TENANT SUITES PASSED ==="
  );
}

runAcceptanceSuite().catch((err) => {
  console.error("Acceptance suite failed:", err);
  process.exit(1);
});
