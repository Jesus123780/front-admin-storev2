'use client'

import {
  Document, Link, Page, pdf, StyleSheet, Text, View
} from '@react-pdf/renderer'
import React from 'react'

import { BRAND_NAME } from '@/utils/brand'

import type {
 OrderReport, ReportSection, ReportTable 
} from './report-model'

/** Un código único no tiene dónde partirse y se saldría de la hoja. */
const breakable = (value: string): string => value.replace(/\S{40}(?=\S)/g, '$&\n')

const styles = StyleSheet.create({
  page: { padding: 32, paddingBottom: 48, fontFamily: 'Helvetica', fontSize: 9, color: '#242424', lineHeight: 1.35 },
  header: { paddingBottom: 10, borderBottomWidth: 1, borderBottomColor: '#dddddd', marginBottom: 6 },
  brand: { fontSize: 20, fontWeight: 700, lineHeight: 1.2, marginBottom: 3 },
  title: { fontSize: 12, fontWeight: 700, lineHeight: 1.3, marginTop: 8, marginBottom: 3 },
  muted: { color: '#666666', fontSize: 8 },
  warning: { borderWidth: 1, borderColor: '#d9a400', backgroundColor: '#fff8e1', padding: 7, marginTop: 8 },
  section: { marginTop: 12 },
  sectionTitle: { fontSize: 11, fontWeight: 700, paddingBottom: 3, marginBottom: 5, borderBottomWidth: 1, borderBottomColor: '#cccccc' },
  row: { flexDirection: 'row', justifyContent: 'space-between', gap: 10, paddingVertical: 2 },
  label: { flexGrow: 1, flexBasis: 0, color: '#444444' },
  value: { flexGrow: 1, flexBasis: 0, textAlign: 'right' },
  strong: { fontWeight: 700, color: '#111111' },
  total: { backgroundColor: '#eeeeee', paddingHorizontal: 6, marginTop: 2 },
  tableHead: { flexDirection: 'row', backgroundColor: '#f0f0f0', paddingVertical: 3, paddingHorizontal: 3, borderBottomWidth: 1, borderBottomColor: '#cccccc' },
  tableRow: { flexDirection: 'row', paddingVertical: 3, paddingHorizontal: 3, borderBottomWidth: 1, borderBottomColor: '#eeeeee' },
  cell: { paddingRight: 4 },
  blockTitle: { fontWeight: 700, marginTop: 6, marginBottom: 2 },
  item: { borderBottomWidth: 1, borderBottomColor: '#eeeeee', paddingVertical: 5 },
  extra: { paddingLeft: 12, marginTop: 2, flexDirection: 'row', justifyContent: 'space-between', gap: 10 },
  footer: { position: 'absolute', left: 32, right: 32, bottom: 20, flexDirection: 'row', justifyContent: 'space-between', color: '#666666', fontSize: 8 }
})

const Table = ({ table }: { table: ReportTable }): React.ReactElement => (
  <View>
    <View style={styles.tableHead} wrap={false}>
      {table.columns.map(column => (
        <Text key={column.key} style={[styles.cell, styles.strong, { flexGrow: column.flex, flexBasis: 0, textAlign: column.align ?? 'left' }]}>{column.label}</Text>
      ))}
    </View>
    {table.rows.map((rowData, index) => (
      <View key={index} style={styles.tableRow} wrap={false}>
        {table.columns.map(column => (
          <Text key={column.key} style={[styles.cell, { flexGrow: column.flex, flexBasis: 0, textAlign: column.align ?? 'left' }]}>{rowData[column.key] ?? ''}</Text>
        ))}
      </View>
    ))}
  </View>
)

const Section = ({ section }: { section: ReportSection }): React.ReactElement => (
  <View style={styles.section}>
    {!section.blocks && <Text style={styles.sectionTitle} minPresenceAhead={60}>{section.title}</Text>}
    {section.rows?.map((item, index) => (
      <View key={`${item.label}-${index}`} style={item.strong ? [styles.row, styles.total] : styles.row} wrap={false}>
        <Text style={[styles.label, item.strong ? styles.strong : {}, item.muted ? styles.muted : {}]}>{item.label}</Text>
        <Text style={[styles.value, item.strong ? styles.strong : {}]}>{item.href ? <Link src={item.href}>{breakable(item.value)}</Link> : breakable(item.value)}</Text>
      </View>
    ))}
    {section.items?.map((item, index) => (
      <View key={`${item.name}-${index}`} style={styles.item} wrap={false}>
        <View style={styles.row}><Text style={[styles.label, styles.strong]}>{item.name}</Text><Text style={styles.value}>{item.total}</Text></View>
        <Text style={styles.muted}>{item.detail}</Text>
        {item.lines.map(line => <Text key={line} style={styles.muted}>{line}</Text>)}
        {item.extras.map(extra => (
          <View key={`${extra.label}-${extra.total}`} style={styles.extra}><Text style={styles.label}>{extra.label}</Text><Text style={styles.value}>{extra.total}</Text></View>
        ))}
        {item.options.map(group => (
          <View key={group.group} style={{ paddingLeft: 12, marginTop: 2 }}>
            <Text>{group.group}</Text>
            {group.choices.map(choice => <Text key={choice} style={styles.muted}>- {choice}</Text>)}
          </View>
        ))}
      </View>
    ))}
    {section.table && <Table table={section.table} />}
    {section.blocks?.map((block, index) => (
      <View key={block.title} wrap={false}>
        {index === 0 && <Text style={styles.sectionTitle}>{section.title}</Text>}
        <Text style={styles.blockTitle}>{block.title}</Text>
        <Table table={block.table} />
      </View>
    ))}
    {section.notes?.map((note, index) => <Text key={index} style={{ marginTop: 3 }}>{note}</Text>)}
    {section.empty && <Text style={styles.muted}>{section.empty}</Text>}
  </View>
)

export const OrderReportDocument = ({ report }: { report: OrderReport }): React.ReactElement => (
  <Document title={`Detalle de venta ${report.reference}`}>
    <Page size='A4' style={styles.page}>
      <View style={styles.header}>
        <Text style={styles.brand}>{report.store.name}</Text>
        {report.store.lines.map(line => <Text key={line}>{line}</Text>)}
        {report.headerNote && <Text style={styles.muted}>{report.headerNote}</Text>}
        <Text style={styles.title}>{report.title}</Text>
        <Text style={styles.muted}>Generado el {report.generatedLabel}</Text>
      </View>
      {report.warnings.length > 0 && (
        <View style={styles.warning}>
          <Text style={styles.strong}>Avisos</Text>
          {report.warnings.map(warning => <Text key={warning}>- {warning}</Text>)}
        </View>
      )}
      {report.sections.map(section => <Section key={section.id} section={section} />)}
      {report.nonFiscalLegend !== null && <Text style={[styles.muted, { textAlign: 'center', marginTop: 16 }]}>{report.nonFiscalLegend}</Text>}
      <Text style={[styles.muted, { textAlign: 'center', marginTop: 16 }]}>{report.footer} · {BRAND_NAME} POS</Text>
      <View style={styles.footer} fixed>
        <Text>{report.reference}</Text>
        <Text render={({ pageNumber, totalPages }) => `Página ${pageNumber} de ${totalPages}`} />
      </View>
    </Page>
  </Document>
)

/** Genera el PDF del informe y lo descarga con el mismo nombre que el comprobante (`VENTA_<referencia>.pdf`). */
export async function downloadOrderReport (report: OrderReport): Promise<void> {
  const blob = await pdf(<OrderReportDocument report={report} />).toBlob()
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = `VENTA_${report.reference.replace(/[^a-zA-Z0-9_-]/g, '_')}.pdf`
  document.body.appendChild(link)
  try { link.click() } finally {
    link.remove()
    setTimeout(() => URL.revokeObjectURL(url), 2000)
  }
}
