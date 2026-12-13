import { NextRequest, NextResponse } from "next/server";
import { getSessionFromRequest } from "@/lib/auth";
import {
  appendAuditLog,
  createInitialSeedDatabase,
  loadDatabase,
  saveDatabase,
} from "@/db/store";
import { generateModularPaymentQuote } from "@/services/payment-rails";
import {
  actorFromAccount,
  sanitizeQuoteForCustomer,
} from "@/services/platform/helpers";
import { buildPlatformStateResponse } from "@/services/platform/query";
import {
  handleApproveOrRejectPayment,
  handleCreatePayment,
} from "@/services/platform/payments";
import {
  handleApproveOrDeclineRequest,
  handleCreatePaymentRequest,
} from "@/services/platform/requests";
import {
  handleCreateBeneficiary,
  handleCreateInvoice,
} from "@/services/platform/contacts-and-invoices";
import { SettlementRail, XrplNetworkMode } from "@/types/aerosettle";

export async function GET(req: NextRequest) {
  const ctx = getSessionFromRequest(req);
  if (!ctx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const db = loadDatabase();
  const account =
    db.accounts.find((a) => a.id === ctx.account.id) || ctx.account;

  return NextResponse.json(buildPlatformStateResponse(db, account));
}

export async function POST(req: NextRequest) {
  try {
    const ctx = getSessionFromRequest(req);
    if (!ctx) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await req.json();
    const { action } = body;
    let db = loadDatabase();
    const account = db.accounts.find((a) => a.id === ctx.account.id);
    if (!account) {
      return NextResponse.json(
        { error: "Account not found." },
        { status: 404 }
      );
    }

    if (action === "RESET_DEMO_DATA") {
      if (account.tenantType !== "ADMIN") {
        return NextResponse.json(
          { error: "Forbidden: Only administrators can reset demo data." },
          { status: 403 }
        );
      }
      db = createInitialSeedDatabase();
      saveDatabase(db);
      return NextResponse.json({ ok: true, message: "Demo database reset." });
    }

    if (action === "SWITCH_XRPL_NETWORK") {
      if (account.tenantType !== "ADMIN") {
        return NextResponse.json(
          { error: "Forbidden: Only administrators can change platform network." },
          { status: 403 }
        );
      }
      const mode = body.networkMode as XrplNetworkMode;
      db.xrplNetworkMode = mode;
      appendAuditLog(db, {
        action: "XRPL_NETWORK_MODE_CHANGED",
        entityType: "WALLET",
        entityId: account.id,
        summary: `Switched XRPL service layer network target to ${mode}.`,
        actor: actorFromAccount(account),
      });
      saveDatabase(db);
      return NextResponse.json({ ok: true, xrplNetworkMode: mode });
    }

    if (action === "CREATE_QUOTE") {
      const quote = generateModularPaymentQuote({
        sourceCurrency: body.sourceCurrency || "USD",
        destinationCurrency: body.destinationCurrency || "BSD",
        sourceAmount: String(body.sourceAmount || "10000"),
        settlementRail: (body.settlementRail || "XRPL_BRIDGE") as SettlementRail,
        isInternational: body.isInternational,
        customSpreadsBps: db.spreadOverridesBps,
      });
      return NextResponse.json({
        ok: true,
        quote:
          account.tenantType === "CUSTOMER"
            ? sanitizeQuoteForCustomer(quote)
            : quote,
      });
    }

    if (action === "CREATE_PAYMENT") {
      const result = handleCreatePayment(db, account, body);
      return NextResponse.json(result.payload, { status: result.status });
    }

    if (action === "APPROVE_OR_REJECT_PAYMENT") {
      const result = handleApproveOrRejectPayment(db, account, body);
      return NextResponse.json(result.payload, { status: result.status });
    }

    if (action === "CREATE_BENEFICIARY") {
      const result = handleCreateBeneficiary(db, account, body);
      return NextResponse.json(result.payload, { status: result.status });
    }

    if (action === "CREATE_INVOICE") {
      const result = handleCreateInvoice(db, account, body);
      return NextResponse.json(result.payload, { status: result.status });
    }

    if (action === "CREATE_PAYMENT_REQUEST") {
      const result = handleCreatePaymentRequest(db, account, body);
      return NextResponse.json(result.payload, { status: result.status });
    }

    if (action === "APPROVE_OR_DECLINE_REQUEST") {
      const result = handleApproveOrDeclineRequest(db, account, body);
      return NextResponse.json(result.payload, { status: result.status });
    }

    return NextResponse.json(
      { error: `Unsupported action: ${action}` },
      { status: 400 }
    );
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : "Internal server error occurred.",
      },
      { status: 500 }
    );
  }
}
