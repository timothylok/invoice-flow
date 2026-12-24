import "server-only";
import path from "node:path";
import { Document, Font, Image, Page, StyleSheet, Text, View, renderToBuffer } from "@react-pdf/renderer";
import type { InvoiceViewModel } from "@/features/invoices/domain";

/*
 * The built-in PDF fonts (Helvetica) drop macrons, so "Māori" prints as "Mori". Google Sans Flex (OFL) covers them,
 * in both Regular and Bold. Verify macrons in the rendered PDF if you change fonts.
 */
const FONT_DIR = path.join(process.cwd(), "assets", "fonts");
Font.register({
  family: "GoogleSansFlex",
  fonts: [
    { src: path.join(FONT_DIR, "GoogleSansFlex-Regular.ttf"), fontWeight: 400 },
    { src: path.join(FONT_DIR, "GoogleSansFlex-Bold.ttf"), fontWeight: 700 },
  ],
});
Font.registerHyphenationCallback((word) => [word]);

const s = StyleSheet.create({
  page: { fontFamily: "GoogleSansFlex", fontSize: 10, padding: 40, color: "#1c1917", lineHeight: 1.4 },
  row: { flexDirection: "row", justifyContent: "space-between" },
  logo: { maxWidth: 140, maxHeight: 60, objectFit: "contain", marginBottom: 8 },
  title: { fontWeight: 700, fontSize: 24, lineHeight: 1.2, color: "#0f766e", textAlign: "right", marginBottom: 4 },
  muted: { color: "#78716c" },
  label: { fontSize: 8, color: "#78716c", textTransform: "uppercase", marginBottom: 2 },
  cancelled: { fontWeight: 700, color: "#b91c1c", fontSize: 12, textAlign: "right", marginTop: 4 },
  block: { marginTop: 22 },
  head: { flexDirection: "row", borderBottomWidth: 1, borderBottomColor: "#d6d3d1", paddingBottom: 4, marginTop: 24, color: "#78716c", fontSize: 8, textTransform: "uppercase" },
  line: { flexDirection: "row", paddingVertical: 6, borderBottomWidth: 0.5, borderBottomColor: "#e7e5e4" },
  cDesc: { flex: 1, paddingRight: 8 },
  cQty: { width: 50, textAlign: "right" },
  cPrice: { width: 80, textAlign: "right" },
  cTotal: { width: 85, textAlign: "right" },
  totals: { marginTop: 14, alignSelf: "flex-end", width: 240 },
  totalRow: { flexDirection: "row", justifyContent: "space-between", paddingVertical: 2 },
  grand: { fontWeight: 700, fontSize: 13, borderTopWidth: 1, borderTopColor: "#d6d3d1", marginTop: 4, paddingTop: 6 },
  due: { fontWeight: 700, fontSize: 15, color: "#0f766e", marginTop: 6, paddingTop: 6, borderTopWidth: 1, borderTopColor: "#0f766e" },
});

export function InvoicePdf({ vm, logo }: { vm: InvoiceViewModel; logo?: { data: Buffer; format: "png" | "jpg" } | null }) {
  return (
    <Document title={vm.number ? `${vm.title} ${vm.number}` : vm.title} author={vm.seller.name} creator="InvoiceFlow" producer="InvoiceFlow">
      <Page size="A4" style={s.page}>
        <View style={s.row}>
          <View style={{ width: 280 }}>
            {/* eslint-disable-next-line jsx-a11y/alt-text -- react-pdf Image is not an HTML img and has no alt */}
            {logo ? <Image src={{ data: logo.data, format: logo.format }} style={s.logo} /> : null}
            <Text style={{ fontSize: 14, fontWeight: 700 }}>{vm.seller.name}</Text>
            {vm.seller.contactPerson ? <Text>{vm.seller.contactPerson}</Text> : null}
            {vm.seller.address ? <Text style={s.muted}>{vm.seller.address}</Text> : null}
            {vm.seller.email ? <Text style={s.muted}>{vm.seller.email}</Text> : null}
            {vm.seller.phone ? <Text style={s.muted}>{vm.seller.phone}</Text> : null}
            {vm.seller.website ? <Text style={s.muted}>{vm.seller.website}</Text> : null}
            {vm.seller.gstNumber ? <Text style={{ marginTop: 4 }}>GST number: {vm.seller.gstNumber}</Text> : null}
          </View>
          <View>
            <Text style={s.title}>{vm.title}</Text>
            {vm.number ? <Text style={{ textAlign: "right", fontSize: 12 }}>{vm.number}</Text> : null}
            {vm.cancelled ? <Text style={s.cancelled}>CANCELLED</Text> : null}
          </View>
        </View>

        <View style={[s.row, s.block]}>
          <View style={{ maxWidth: 280 }}>
            <Text style={s.label}>{vm.partyLabel}</Text>
            <Text>{vm.buyer.name}</Text>
            {vm.buyer.companyName ? <Text>{vm.buyer.companyName}</Text> : null}
            {vm.buyer.address ? <Text style={s.muted}>{vm.buyer.address}</Text> : null}
            {vm.buyer.email ? <Text style={s.muted}>{vm.buyer.email}</Text> : null}
          </View>
          <View style={{ width: 170 }}>
            <View style={s.totalRow}>
              <Text style={s.muted}>{vm.issueLabel}</Text>
              <Text>{vm.issueDate}</Text>
            </View>
            <View style={s.totalRow}>
              <Text style={s.muted}>{vm.dueLabel}</Text>
              <Text>{vm.dueDate}</Text>
            </View>
          </View>
        </View>

        <View style={s.head} fixed>
          <Text style={s.cDesc}>Description</Text>
          <Text style={s.cQty}>Qty</Text>
          <Text style={s.cPrice}>Unit price</Text>
          <Text style={s.cTotal}>Amount</Text>
        </View>
        {vm.lines.map((l, i) => (
          <View key={i} style={s.line} wrap={false}>
            <Text style={s.cDesc}>{l.description}</Text>
            <Text style={s.cQty}>{l.quantity}</Text>
            <Text style={s.cPrice}>{l.unitPrice}</Text>
            <Text style={s.cTotal}>{l.total}</Text>
          </View>
        ))}

        <View style={s.totals} wrap={false}>
          {vm.totals.map((t) => (
            <View key={t.key} style={[s.totalRow, t.emphasis ? s.grand : {}, t.muted ? s.muted : {}]}>
              <Text>{t.label}</Text>
              <Text>{t.value}</Text>
            </View>
          ))}
          {vm.amountDueLabel ? (
            <View style={[s.totalRow, s.due]}>
              <Text>{vm.amountDueLabel}</Text>
              <Text>{vm.amountDue}</Text>
            </View>
          ) : null}
        </View>

        {vm.bank || vm.paymentInstructions ? (
          <View style={s.block} wrap={false}>
            <Text style={s.label}>Payment</Text>
            {vm.bank ? (
              <Text>
                Bank account{vm.bank.accountName ? ` (${vm.bank.accountName})` : ""}: {vm.bank.accountNumber}
              </Text>
            ) : null}
            {vm.paymentInstructions ? <Text style={s.muted}>{vm.paymentInstructions}</Text> : null}
          </View>
        ) : null}
        {vm.terms ? (
          <View style={s.block} wrap={false}>
            <Text style={s.label}>Terms</Text>
            <Text style={s.muted}>{vm.terms}</Text>
          </View>
        ) : null}
        {vm.notes ? (
          <View style={s.block} wrap={false}>
            <Text style={s.label}>{vm.notesLabel}</Text>
            <Text style={s.muted}>{vm.notes}</Text>
          </View>
        ) : null}
      </Page>
    </Document>
  );
}

export function renderInvoicePdf(vm: InvoiceViewModel, logo?: { data: Buffer; format: "png" | "jpg" } | null): Promise<Buffer> {
  return renderToBuffer(<InvoicePdf vm={vm} logo={logo} />);
}
