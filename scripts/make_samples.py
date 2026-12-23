#!/usr/bin/env python3
"""Generate the bundled, entirely fictional Office demo documents."""
from __future__ import annotations

import sys
from pathlib import Path

from docx import Document
from docx.enum.table import WD_TABLE_ALIGNMENT
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.oxml.ns import qn
from docx.shared import Cm, Pt, RGBColor
from pptx import Presentation
from pptx.dml.color import RGBColor as PptColor
from pptx.util import Inches, Pt as PptPt
import xlsxwriter

OUT = Path(__file__).resolve().parent.parent / "samples"
OUT.mkdir(parents=True, exist_ok=True)

FONT_SANS = "PingFang SC"
FONT_SERIF = "Songti SC"


def set_doc_font(style, name: str, size: float, bold: bool | None = None, color: str | None = None) -> None:
    style.font.name = name
    style.font.size = Pt(size)
    if bold is not None:
        style.font.bold = bold
    if color:
        style.font.color.rgb = RGBColor.from_string(color)
    rpr = style.element.get_or_add_rPr()
    rfonts = rpr.find(qn("w:rFonts"))
    if rfonts is None:
        rfonts = rpr.makeelement(qn("w:rFonts"), {})
        rpr.append(rfonts)
    rfonts.set(qn("w:eastAsia"), name)


def add_para(doc: Document, text: str, *, style: str | None = None, space_after: float = 6, align=None):
    p = doc.add_paragraph(style=style)
    run = p.add_run(text)
    p.paragraph_format.space_after = Pt(space_after)
    if align is not None:
        p.alignment = align
    return p


def add_heading(doc: Document, text: str, level: int):
    return doc.add_paragraph(text, style=f"Heading {level}")


def add_table(doc: Document, rows: list[list[str]], widths_cm: list[float]):
    table = doc.add_table(rows=len(rows), cols=len(rows[0]))
    table.style = "Table Grid"
    table.alignment = WD_TABLE_ALIGNMENT.CENTER
    for r, row in enumerate(rows):
        for c, value in enumerate(row):
            cell = table.cell(r, c)
            cell.width = Cm(widths_cm[c])
            cell.text = ""
            p = cell.paragraphs[0]
            p.paragraph_format.space_after = Pt(0)
            run = p.add_run(value)
            run.font.name = FONT_SANS
            run._element.get_or_add_rPr().rFonts.set(qn("w:eastAsia"), FONT_SANS)
            run.font.size = Pt(9.5)
            if r == 0:
                run.font.bold = True
                run.font.color.rgb = RGBColor.from_string("1F4C3A")
                shading = cell._tc.get_or_add_tcPr()
                shd = shading.makeelement(qn("w:shd"), {qn("w:val"): "clear", qn("w:fill"): "E8F0E9"})
                shading.append(shd)
    return table


def build_contract(revised: bool) -> Path:
    doc = Document()
    section = doc.sections[0]
    section.top_margin = Cm(2.2)
    section.bottom_margin = Cm(2.2)
    section.left_margin = Cm(2.5)
    section.right_margin = Cm(2.5)

    styles = doc.styles
    set_doc_font(styles["Normal"], FONT_SANS, 10.5, color="27342C")
    styles["Normal"].paragraph_format.line_spacing = 1.45
    set_doc_font(styles["Title"], FONT_SERIF, 26, bold=True, color="1D2A23")
    set_doc_font(styles["Heading 1"], FONT_SERIF, 15, bold=True, color="1F4C3A")
    styles["Heading 1"].paragraph_format.space_before = Pt(14)
    styles["Heading 1"].paragraph_format.space_after = Pt(6)
    set_doc_font(styles["Heading 2"], FONT_SERIF, 12.5, bold=True, color="1F4C3A")

    title = doc.add_paragraph("设备采购合同", style="Title")
    title.alignment = WD_ALIGN_PARAGRAPH.CENTER
    title.paragraph_format.space_after = Pt(6)
    meta = add_para(doc, "合同编号：XC-2026-0417　　签订日期：2026 年 3 月 18 日", align=WD_ALIGN_PARAGRAPH.CENTER, space_after=12)
    for run in meta.runs:
        run.font.size = Pt(9)
        run.font.color.rgb = RGBColor.from_string("6F786F")

    add_para(doc, "甲方（采购方）：星川科技有限公司", space_after=2)
    add_para(doc, "乙方（供应方）：远山供应链有限公司", space_after=10)
    add_para(doc, "根据《中华人民共和国民法典》及相关法律法规，甲乙双方本着平等自愿、诚实信用的原则，就智能仓储设备采购及配套服务事宜达成如下协议：")

    add_heading(doc, "一、合作范围", 1)
    add_para(doc, "甲方委托乙方向其提供智能仓储设备的供货、安装调试及质保服务，具体设备型号与数量以合同附件《交付清单》为准。")
    add_para(doc, "乙方应保证所提供的设备为全新、未使用过的原厂正品，并符合国家及行业相关质量标准。")

    add_heading(doc, "二、交付与验收", 1)
    if revised:
        add_para(doc, "2.1 乙方应于合同生效之日起 20 个工作日内完成全部设备的交付与安装调试。")
    else:
        add_para(doc, "2.1 乙方应于合同生效之日起 30 个工作日内完成全部设备的交付与安装调试。")
    add_para(doc, "2.2 甲方应在收到设备后 5 个工作日内组织验收，逾期未提出书面异议的，视为验收合格。")
    if revised:
        add_para(doc, "2.3 乙方应在交付前提供完整的技术资料、合格证明及操作培训，培训不少于 2 场。")
    else:
        add_para(doc, "2.4 如因甲方场地原因导致安装延期，双方应另行协商顺延期限。")

    add_heading(doc, "三、合同价款与支付", 1)
    add_para(doc, "本合同含税总价为人民币 486,000 元（大写：肆拾捌万陆仟元整），该价款已包含设备价款、运输费、安装调试费及培训费用。")
    if revised:
        add_para(doc, "合同签订后 5 个工作日内，甲方向乙方支付合同总价的 20% 作为预付款；验收合格后支付 70%；余款 10% 作为质保金，于质保期满后无息支付。")
        add_para(doc, "乙方收款前应向甲方开具等额、合法有效的增值税专用发票。")
    else:
        add_para(doc, "合同签订后 5 个工作日内，甲方向乙方支付合同总价的 30% 作为预付款；验收合格后支付 60%；余款 10% 作为质保金，于质保期满后无息支付。")
    add_para(doc, "乙方收款账户信息以合同附件《收款账户确认函》为准，账户变更须提前 5 个工作日书面通知甲方。")

    add_heading(doc, "四、交付清单", 1)
    table_rows = [
        ["序号", "设备名称", "型号", "数量", "单价（元）", "金额（元）"],
        ["1", "智能分拣机", "XC-S100", "2", "68,000", "136,000"],
        ["2", "自动打包台", "XC-P20", "4" if revised else "3", "12,000", "48,000" if revised else "36,000"],
        ["3", "输送线", "XC-C08", "1", "49,000" if revised else "45,000", "49,000" if revised else "45,000"],
        ["4", "安装调试服务", "—", "1", "18,000", "18,000"],
    ]
    if revised:
        table_rows.append(["5", "操作培训服务", "—", "2", "3,000", "6,000"])
    add_table(doc, table_rows, [1.3, 3.3, 2.4, 1.4, 2.5, 2.6])
    add_para(doc, "注：上表所列金额均为含税金额，币种为人民币。", space_after=8).runs[0].font.size = Pt(9)
    note = doc.paragraphs[-1].runs[0]
    note.font.color.rgb = RGBColor.from_string("7B8279")

    add_heading(doc, "五、质保与售后", 1)
    add_para(doc, "设备质保期为验收合格之日起 12 个月。质保期内因设备自身质量问题导致的故障，乙方应免费维修或更换。")
    add_para(doc, "乙方未在接到通知后 48 小时内响应的，甲方有权委托第三方维修，由此产生的费用由乙方承担。")

    add_heading(doc, "六、争议解决", 1)
    if revised:
        add_para(doc, "因本合同引起的或与本合同有关的任何争议，双方应友好协商解决；协商不成的，提交甲方所在地有管辖权的人民法院诉讼解决。")
    else:
        add_para(doc, "因本合同引起的或与本合同有关的任何争议，双方应友好协商解决；协商不成的，提交合同签订地人民法院诉讼解决。")
    add_para(doc, "本合同自双方加盖公章之日起生效，一式肆份，甲乙双方各执贰份，具有同等法律效力。")

    doc.add_paragraph()
    sign = doc.add_paragraph("甲方（盖章）：星川科技有限公司　　　　乙方（盖章）：远山供应链有限公司")
    sign.paragraph_format.space_before = Pt(18)
    for run in sign.runs:
        run.font.size = Pt(10)
    add_para(doc, "日期：2026 年 3 月 18 日　　　　　　　日期：2026 年 3 月 18 日", space_after=0).runs[0].font.size = Pt(10)

    name = "设备采购合同_修订版.docx" if revised else "设备采购合同_原版.docx"
    path = OUT / name
    doc.save(path)
    return path


def build_workbook(revised: bool) -> Path:
    name = "报价单_修订版.xlsx" if revised else "报价单_原版.xlsx"
    path = OUT / name
    wb = xlsxwriter.Workbook(path)
    wb.set_properties({"title": "星川科技智能仓储项目报价单", "author": "并阅示例", "subject": "Office diff demo"})

    green = "#1F4C3A"
    light_green = "#E8F0E9"
    amber = "#FBF0D9"
    text_color = "#27342C"
    base = {"font_name": "PingFang SC", "font_size": 11, "font_color": text_color, "valign": "vcenter"}
    fmt_title = wb.add_format({**base, "bold": True, "font_size": 16, "font_name": "Songti SC", "font_color": green, "align": "left"})
    fmt_header = wb.add_format({**base, "bold": True, "bg_color": green, "font_color": "#FFFFFF", "border": 1, "border_color": "#D7D2C6", "align": "center"})
    fmt_text = wb.add_format({**base, "border": 1, "border_color": "#DDD8CC"})
    fmt_center = wb.add_format({**base, "border": 1, "border_color": "#DDD8CC", "align": "center"})
    fmt_money = wb.add_format({**base, "border": 1, "border_color": "#DDD8CC", "num_format": "#,##0", "align": "right"})
    fmt_total_label = wb.add_format({**base, "bold": True, "border": 1, "border_color": "#DDD8CC", "align": "right", "bg_color": light_green})
    fmt_total = wb.add_format({**base, "bold": True, "border": 1, "border_color": "#DDD8CC", "num_format": "#,##0", "align": "right", "bg_color": light_green, "font_color": green})
    fmt_note = wb.add_format({**base, "italic": True, "font_color": "#7B8279", "font_size": 10, "text_wrap": True})
    fmt_band = wb.add_format({**base, "border": 1, "border_color": "#DDD8CC", "bg_color": "#FBFAF6", "align": "center"})

    # ---- Sheet 1: 报价明细 ----
    ws = wb.add_worksheet("报价明细")
    ws.hide_gridlines(2)
    ws.set_column("A:A", 6)
    ws.set_column("B:B", 19)
    ws.set_column("C:C", 14)
    ws.set_column("D:D", 14)
    ws.set_column("E:E", 8)
    ws.set_column("F:F", 15)
    ws.set_column("G:G", 22)
    ws.set_row(0, 32)
    ws.merge_range("A1:G1", "星川科技智能仓储项目报价单", fmt_title)
    ws.set_row(1, 24)
    headers = ["序号", "产品名称", "型号", "单价（元）", "数量", "金额（元）", "备注"]
    for c, h in enumerate(headers):
        ws.write(1, c, h, fmt_header)
    ws.freeze_panes(2, 0)

    qty_pack = 4 if revised else 3
    price_line = 49000 if revised else 45000
    ws.write_string(2, 0, "1", fmt_center)
    ws.write_string(2, 1, "智能分拣机", fmt_text)
    ws.write_string(2, 2, "XC-S100", fmt_center)
    ws.write_number(2, 3, 68000, fmt_money)
    ws.write_number(2, 4, 2, fmt_center)
    ws.write_formula(2, 5, "=D3*E3", fmt_money, 136000)
    ws.write_string(2, 6, "含安装", fmt_text)

    ws.write_string(3, 0, "2", fmt_center)
    ws.write_string(3, 1, "自动打包台", fmt_text)
    ws.write_string(3, 2, "XC-P20", fmt_center)
    ws.write_number(3, 3, 12000, fmt_money)
    ws.write_number(3, 4, qty_pack, fmt_center)
    ws.write_formula(3, 5, "=D4*E4", fmt_money, 12000 * qty_pack)
    ws.write_string(3, 6, "标准配置", fmt_text)

    ws.write_string(4, 0, "3", fmt_center)
    ws.write_string(4, 1, "输送线", fmt_text)
    ws.write_string(4, 2, "XC-C08", fmt_center)
    ws.write_number(4, 3, price_line, fmt_money)
    ws.write_number(4, 4, 1, fmt_center)
    ws.write_formula(4, 5, "=D5*E5", fmt_money, price_line)
    ws.write_string(4, 6, "", fmt_text)

    ws.write_string(5, 0, "4", fmt_center)
    ws.write_string(5, 1, "安装调试服务", fmt_text)
    ws.write_string(5, 2, "—", fmt_center)
    ws.write_number(5, 3, 18000, fmt_money)
    ws.write_number(5, 4, 1, fmt_center)
    ws.write_formula(5, 5, "=D6*E6", fmt_money, 18000)
    ws.write_string(5, 6, "现场服务", fmt_text)

    if revised:
        ws.write_string(6, 0, "5", fmt_center)
        ws.write_string(6, 1, "操作培训服务", fmt_text)
        ws.write_string(6, 2, "—", fmt_center)
        ws.write_number(6, 3, 3000, fmt_money)
        ws.write_number(6, 4, 2, fmt_center)
        ws.write_formula(6, 5, "=D7*E7", fmt_money, 6000)
        ws.write_string(6, 6, "含 2 场培训", fmt_text)

    total_value = (136000 + 12000 * qty_pack + price_line + 18000 + (6000 if revised else 0))
    ws.write_string(7, 4, "合计", fmt_total_label)
    ws.write_formula(7, 5, "=SUM(F3:F7)", fmt_total, total_value)
    ws.write_string(7, 6, "含税", fmt_total_label)

    ws.write_string(9, 0, "", fmt_text)
    note = "含税价 · 报价有效期 15 天" if revised else "含税价 · 报价有效期 30 天"
    ws.merge_range("A10:G10", note, fmt_note)
    ws.set_row(9, 24)

    # ---- Sheet 2: 交付计划 ----
    ws2 = wb.add_worksheet("交付计划")
    ws2.hide_gridlines(2)
    ws2.set_column("A:A", 16)
    ws2.set_column("B:B", 16)
    ws2.set_column("C:C", 16)
    ws2.set_column("D:D", 14)
    ws2.set_row(0, 32)
    ws2.merge_range("A1:D1", "项目交付计划", fmt_title)
    ws2.set_row(1, 24)
    for c, h in enumerate(["阶段", "计划开始", "计划完成", "负责人"]):
        ws2.write(1, c, h, fmt_header)
    plan_old = [
        ("需求确认", "2026-04-01", "2026-04-05", "李敏"),
        ("系统部署", "2026-04-08", "2026-04-22", "王磊"),
        ("设备联调", "2026-04-23", "2026-05-08", "王磊"),
        ("试运行", "2026-05-11", "2026-05-22", "陈晨"),
    ]
    plan = [
        ("需求确认", "2026-04-01", "2026-04-05", "李敏"),
        ("系统部署", "2026-04-08", "2026-04-20" if revised else "2026-04-22", "王磊"),
        ("设备联调", "2026-04-23", "2026-05-08", "王磊"),
        ("试运行", "2026-05-11", "2026-05-22", "赵宁" if revised else "陈晨"),
    ]
    if revised:
        plan.append(("项目验收", "2026-05-25", "2026-05-29", "李敏"))
    for r, row in enumerate(plan, start=2):
        for c, value in enumerate(row):
            ws2.write(r, c, value, fmt_center if c > 0 else fmt_text)

    # ---- Sheet 3 (revised only): 验收标准 ----
    if revised:
        ws3 = wb.add_worksheet("验收标准")
        ws3.hide_gridlines(2)
        ws3.set_column("A:A", 14)
        ws3.set_column("B:B", 28)
        ws3.set_column("C:C", 24)
        ws3.set_row(0, 32)
        ws3.merge_range("A1:C1", "项目验收标准", fmt_title)
        ws3.set_row(1, 24)
        for c, h in enumerate(["类别", "验收指标", "目标值"]):
            ws3.write(1, c, h, fmt_header)
        standards = [
            ("效率", "日均出库处理能力", "不低于 12,000 单"),
            ("准确率", "分拣准确率", "不低于 99.9%"),
            ("可用性", "系统月度可用率", "不低于 99.5%"),
            ("培训", "完成操作培训", "不少于 2 场"),
        ]
        for r, row in enumerate(standards, start=2):
            for c, value in enumerate(row):
                ws3.write(r, c, value, fmt_center if c == 0 else fmt_text)

    # ---- Sheet 4 (original only): 旧版备注 ----
    if not revised:
        ws4 = wb.add_worksheet("旧版备注")
        ws4.hide_gridlines(2)
        ws4.set_column("A:A", 74)
        ws4.set_row(0, 32)
        ws4.write_string(0, 0, "旧版项目备注", fmt_title)
        ws4.write_string(2, 0, "本表为旧版项目备注，正式版本已迁移至验收标准。", fmt_text)
        ws4.write_string(3, 0, "联系人：李敏 / 138-0000-0000", fmt_text)
        ws4.write_string(4, 0, "版本：2026-03-01", fmt_text)

    wb.close()
    return path


def set_pptx_font(run, name: str, size: int, bold: bool = False, color: str | None = None):
    run.font.name = name
    run.font.size = PptPt(size)
    run.font.bold = bold
    if color:
        run.font.color.rgb = PptColor.from_string(color)


def style_text_frame(text_frame, *, title: bool, size: int | None = None):
    for p in text_frame.paragraphs:
        if title:
            p.alignment = 1  # center
        for run in p.runs:
            set_pptx_font(
                run,
                FONT_SERIF if title else FONT_SANS,
                size or (32 if title else 20),
                bold=title,
                color="1D2A23" if title else "344239",
            )


def add_bullets(text_frame, bullets: list[str], size: int = 20):
    text_frame.clear()
    for idx, text in enumerate(bullets):
        p = text_frame.paragraphs[0] if idx == 0 else text_frame.add_paragraph()
        p.text = text
        p.level = 0
        p.space_after = PptPt(12)
        for run in p.runs:
            set_pptx_font(run, FONT_SANS, size, color="344239")


def build_deck(revised: bool) -> Path:
    prs = Presentation()
    prs.slide_width = Inches(13.333)
    prs.slide_height = Inches(7.5)
    title_layout = prs.slide_layouts[0]
    content_layout = prs.slide_layouts[1]
    blank_layout = prs.slide_layouts[6]

    # Slide 1: cover
    slide = prs.slides.add_slide(title_layout)
    slide.shapes.title.left = Inches(1.0)
    slide.shapes.title.top = Inches(2.1)
    slide.shapes.title.width = Inches(11.3)
    slide.shapes.title.height = Inches(1.3)
    slide.shapes.title.text = "2026 年度仓储服务方案"
    style_text_frame(slide.shapes.title.text_frame, title=True, size=42)
    sub = slide.placeholders[1]
    sub.left = Inches(1.0)
    sub.top = Inches(3.7)
    sub.width = Inches(11.3)
    sub.height = Inches(1.0)
    sub.text = "星川科技 × 远山供应链 · 2026 年 3 月"
    for p in sub.text_frame.paragraphs:
        p.alignment = 1
        for run in p.runs:
            set_pptx_font(run, FONT_SANS, 20, color="6F786F")

    # Slide 2: background
    slide = prs.slides.add_slide(content_layout)
    slide.shapes.title.left = Inches(0.75)
    slide.shapes.title.top = Inches(0.5)
    slide.shapes.title.width = Inches(11.8)
    slide.shapes.title.height = Inches(1.0)
    slide.shapes.title.text = "项目背景"
    style_text_frame(slide.shapes.title.text_frame, title=True, size=32)
    body = slide.placeholders[1]
    body.left = Inches(0.95)
    body.top = Inches(1.95)
    body.width = Inches(11.4)
    body.height = Inches(4.4)
    bullets = [
        ("现有仓库日均出库 12,000 单，峰值处理能力接近上限。" if revised else "现有仓库日均出库 8,000 单，峰值处理能力接近上限。"),
        "人工分拣差错率约为 0.6%，影响客户履约体验。",
        "计划在 2026 年第二季度完成仓储自动化升级。",
    ]
    if revised:
        bullets.append("新增冷链暂存区，满足生鲜业务增长需求。")
    add_bullets(body.text_frame, bullets)
    slide.notes_slide.notes_text_frame.text = (
        "备注：出库峰值数据已与客户确认，最终以 12,000 单为准。"
        if revised
        else "备注：请与客户确认最终出库峰值数据。"
    )

    # Slide 3: scope table
    slide = prs.slides.add_slide(content_layout)
    slide.shapes.title.left = Inches(0.75)
    slide.shapes.title.top = Inches(0.5)
    slide.shapes.title.width = Inches(11.8)
    slide.shapes.title.height = Inches(1.0)
    slide.shapes.title.text = "服务范围"
    style_text_frame(slide.shapes.title.text_frame, title=True, size=32)
    # remove the empty body placeholder
    for shape in list(slide.placeholders):
        if shape.placeholder_format.idx == 1:
            shape._element.getparent().remove(shape._element)
    rows = [
        ["服务模块", "服务内容", "响应时限"],
        ["入库管理", "收货、质检、上架", "2 小时"],
        ["出库管理", "波次拣选、复核、装车", "3 小时" if revised else "4 小时"],
        ["盘点管理", "月度全盘、差异分析", "24 小时"],
    ]
    if revised:
        rows.append(["退货管理", "退货验收与二次上架", "24 小时"])
    table_shape = slide.shapes.add_table(len(rows), 3, Inches(0.85), Inches(1.85), Inches(11.6), Inches(3.7))
    table = table_shape.table
    table.columns[0].width = Inches(2.5)
    table.columns[1].width = Inches(6.3)
    table.columns[2].width = Inches(2.8)
    for r, row in enumerate(rows):
        for c, value in enumerate(row):
            cell = table.cell(r, c)
            cell.text = value
            cell.fill.solid()
            cell.fill.fore_color.rgb = PptColor.from_string("E8F0E9" if r == 0 else "FFFEFB")
            for p in cell.text_frame.paragraphs:
                for run in p.runs:
                    set_pptx_font(run, FONT_SANS, 18, bold=(r == 0), color="1F4C3A" if r == 0 else "344239")

    # Slide 4: plan
    slide = prs.slides.add_slide(content_layout)
    slide.shapes.title.left = Inches(0.75)
    slide.shapes.title.top = Inches(0.5)
    slide.shapes.title.width = Inches(11.8)
    slide.shapes.title.height = Inches(1.0)
    slide.shapes.title.text = "实施计划"
    style_text_frame(slide.shapes.title.text_frame, title=True, size=32)
    body = slide.placeholders[1]
    body.left = Inches(0.95)
    body.top = Inches(1.95)
    body.width = Inches(11.4)
    body.height = Inches(4.4)
    plan = [
        "第 1—2 周：完成现场调研与流程梳理。",
        "第 3—5 周：系统部署、设备联调与数据迁移。" if revised else "第 3—6 周：系统部署、设备联调与数据迁移。",
        "第 7—8 周：试运行并完成操作培训。",
    ]
    if revised:
        plan.append("第 9 周：项目验收与正式上线。")
    add_bullets(body.text_frame, plan)

    # Slide 5: pricing
    slide = prs.slides.add_slide(content_layout)
    slide.shapes.title.left = Inches(0.75)
    slide.shapes.title.top = Inches(0.5)
    slide.shapes.title.width = Inches(11.8)
    slide.shapes.title.height = Inches(1.0)
    slide.shapes.title.text = "报价与付款"
    style_text_frame(slide.shapes.title.text_frame, title=True, size=32)
    body = slide.placeholders[1]
    body.left = Inches(0.95)
    body.top = Inches(1.95)
    body.width = Inches(11.4)
    body.height = Inches(4.4)
    payment = (
        "合同签订后支付 20% 预付款，上线验收后支付 70%，余款 10% 为质保金。"
        if revised
        else "合同签订后支付 30% 预付款，上线验收后支付 60%，余款 10% 为质保金。"
    )
    add_bullets(
        body.text_frame,
        ["项目总报价为人民币 286,000 元（含税）。", payment, "硬件设备质保期为 12 个月。"],
    )

    # Slide 6: old appendix vs new risk section
    slide = prs.slides.add_slide(content_layout)
    slide.shapes.title.left = Inches(0.75)
    slide.shapes.title.top = Inches(0.5)
    slide.shapes.title.width = Inches(11.8)
    slide.shapes.title.height = Inches(1.0)
    slide.shapes.title.text = "风险与应对" if revised else "附件：现有仓库布局"
    style_text_frame(slide.shapes.title.text_frame, title=True, size=32)
    body = slide.placeholders[1]
    body.left = Inches(0.95)
    body.top = Inches(1.95)
    body.width = Inches(11.4)
    body.height = Inches(4.4)
    if revised:
        add_bullets(
            body.text_frame,
            ["系统切换期间设置双轨运行，确保业务不中断。", "每周召开项目例会，跟踪进度与问题闭环。"],
        )
    else:
        add_bullets(body.text_frame, ["A 区：常温存储区，面积约 1,200 平方米。", "B 区：打包发货区，设置 6 个复核工位。"])

    name = "仓储服务方案_修订版.pptx" if revised else "仓储服务方案_原版.pptx"
    path = OUT / name
    prs.save(path)
    return path


def main():
    outputs = []
    for revised in (False, True):
        outputs.append(build_contract(revised))
        outputs.append(build_workbook(revised))
        outputs.append(build_deck(revised))
    for path in outputs:
        print(f"{path.name}: {path.stat().st_size:,} bytes")


if __name__ == "__main__":
    sys.exit(main())
