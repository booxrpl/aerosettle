import { NextRequest, NextResponse } from "next/server";
import { getSessionFromRequest } from "@/lib/auth";
import { loadDatabase } from "@/db/store";
import {
  fetchXrplAccountBalance,
  findXrplCrossCurrencyPaths,
  isValidXrplClassicAddress,
  verifyXrplTransactionOnLedger,
  XRPL_ENDPOINTS,
} from "@/services/xrpl-service";
import { XrplNetworkMode } from "@/types/aerosettle";

export async function GET(req: NextRequest) {
  const ctx = getSessionFromRequest(req);
  if (!ctx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { searchParams } = new URL(req.url);
  const db = loadDatabase();
  const network =
    (searchParams.get("network") as XrplNetworkMode) || db.xrplNetworkMode;
  const address =
    searchParams.get("address") || ctx.account.wallet.classicAddress;

  const accountInfo = await fetchXrplAccountBalance(
    address,
    network,
    "0"
  );

  return NextResponse.json({
    ok: true,
    endpoints: XRPL_ENDPOINTS,
    accountInfo,
    wallet: ctx.account.wallet,
  });
}

export async function POST(req: NextRequest) {
  try {
    const ctx = getSessionFromRequest(req);
    if (!ctx) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await req.json();
    const db = loadDatabase();
    const network = (body.network as XrplNetworkMode) || db.xrplNetworkMode;
    const defaultAddress = ctx.account.wallet.classicAddress;

    if (body.action === "VERIFY_HASH") {
      const result = await verifyXrplTransactionOnLedger(
        String(body.txHash || ""),
        network
      );
      return NextResponse.json({ ok: true, verification: result });
    }

    if (body.action === "QUERY_BALANCE") {
      const address = String(body.address || defaultAddress);
      const accountInfo = await fetchXrplAccountBalance(
        address,
        network,
        "0"
      );
      return NextResponse.json({ ok: true, accountInfo });
    }

    if (body.action === "FUND_TESTNET_FAUCET") {
      const address = String(body.address || defaultAddress).trim();
      if (!isValidXrplClassicAddress(address)) {
        return NextResponse.json(
          { error: "Invalid XRPL classic address." },
          { status: 400 }
        );
      }

      try {
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 5000);
        const res = await fetch("https://faucet.altnet.rippletest.net/accounts", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ destination: address }),
          signal: controller.signal,
        });
        clearTimeout(timeout);
        if (!res.ok) {
          throw new Error(`Faucet HTTP ${res.status}`);
        }
        const data = await res.json();
        return NextResponse.json({
          ok: true,
          funded: true,
          network: "XRPL_TESTNET",
          address,
          amountXrp: data.amount || 100,
          message: `Testnet Faucet funded ${address} with ${data.amount || 100} test XRP.`,
        });
      } catch {
        return NextResponse.json({
          ok: true,
          funded: false,
          simulatedFallback: true,
          address,
          message:
            "Testnet faucet is unreachable from this offline/sandbox environment. Your XRPL classic address is cryptographically valid and can be funded at https://xrpl.org/resources/dev-tools/xrp-faucets.",
        });
      }
    }

    if (body.action === "FIND_PATHS") {
      const paths = await findXrplCrossCurrencyPaths({
        sourceAccount: String(body.sourceAccount || defaultAddress),
        destinationAccount: String(
          body.destinationAccount || "rPT1Sjq2YGrBMTttX4GZHjKu9dyfzbpAYe"
        ),
        destinationAmountUsd: String(body.amountUsd || "1000"),
        destinationCurrency: String(body.destinationCurrency || "BSD"),
        network,
      });
      return NextResponse.json({ ok: true, paths });
    }

    return NextResponse.json(
      { error: "Unknown XRPL service action" },
      { status: 400 }
    );
  } catch (err) {
    return NextResponse.json(
      {
        error: err instanceof Error ? err.message : "XRPL service error",
      },
      { status: 500 }
    );
  }
}
