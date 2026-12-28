//! The text of a painted page and where its words are, for the text layer of the preview.

use kurbo::{Affine, Point};
use serde_json::{Value, json};
use umbruch::display_list::text::{PositionedGlyphRun, PositionedGlyphRuns};
use umbruch::display_list::{DisplayItem, PrintPage, PrintPages};
use umbruch::layout::components::{Paragraph, PieceKind, TextOperator};
use umbruch::layout::text::clusters::PieceClusters;
use umbruch::style::properties::computed::PaintColor;
use umbruch::tagging::{ContentTag, StructNodeId, StructureTree};

/// See `CpuViewer::text`.
pub fn runs(page: &PrintPage, pages: &PrintPages) -> Vec<Value> {
    let mut found = Vec::new();
    let mut scratch = Vec::new();
    // the graphics state, as far as it moves the text (see umbruch::paint)
    let mut transform = Affine::IDENTITY;
    let mut saved = Vec::new();
    for (block, item) in page.display_list.items().enumerate() {
        match item {
            DisplayItem::Push => saved.push(transform),
            DisplayItem::Pop => transform = saved.pop().unwrap_or(transform),
            DisplayItem::Translate(x, y) => transform *= Affine::translate((f64::from(x.to_px()), f64::from(y.to_px()))),
            DisplayItem::Transform(matrix) => transform *= Affine::new(matrix.map(f64::from)),
            DisplayItem::Paragraph(paragraph) => {
                let marks = marks(paragraph);
                let mut runs = PositionedGlyphRuns::new(paragraph, &pages.font_map, PaintColor::srgb(0, 0, 0, 255));
                while let Some(run) = runs.next_run(&mut scratch) {
                    let placement = transform * Affine::new(run.transform);
                    let [a, b, c, d, ..] = placement.as_coeffs();
                    if a <= 0.0 || d <= 0.0 || b != 0.0 || c != 0.0 {
                        continue;
                    }
                    let (words, formula) = words(paragraph, &run, placement);
                    if words.is_empty() {
                        continue;
                    }
                    let mut value = json!({
                        "block": block, "formula": formula,
                        "y": (placement * Point::ORIGIN).y, "size": f64::from(run.font_size.to_px()) * d, "words": words,
                    });
                    match marks[..marks.partition_point(|(start, _)| *start <= run.source_range.start)].last() {
                        Some((_, Mark::Artifact)) => continue,
                        Some((_, Mark::Content(tag))) => {
                            let node = block_node(&pages.structure, tag.node);
                            value["node"] = json!(node);
                            value["role"] = json!(pages.structure.role(node));
                            value["slot"] = json!(tag.slot);
                        }
                        _ => {}
                    }
                    found.push(value);
                }
            }
            _ => {}
        }
    }
    found
}

/// What the tags of the PDF say about some glyphs.
#[derive(Clone, Copy)]
enum Mark {
    Content(ContentTag),
    /// Not part of the text of the document: a page number, a running head.
    Artifact,
    Nothing,
}

/// The marks of the glyphs of a paragraph: each is that of the glyphs from an index on.
fn marks(paragraph: &Paragraph) -> Vec<(usize, Mark)> {
    let mut marks = Vec::new();
    let mut open = Vec::new();
    for op in paragraph.ops.iter() {
        let innermost = open.last().copied().unwrap_or(Mark::Nothing);
        match op {
            TextOperator::BeginTag(tag) => open.push(Mark::Content(*tag)),
            TextOperator::BeginArtifact => open.push(Mark::Artifact),
            TextOperator::BeginActualText(_) => open.push(innermost),
            TextOperator::EndMarkedContent => drop(open.pop()),
            TextOperator::KernedGlyphs(range) => marks.push((range.start as usize, innermost)),
            _ => {}
        }
    }
    marks.sort_by_key(|(start, _)| *start); // the text of a formula comes after that of its paragraph
    marks
}

/// The paragraph, cell, heading, ... that a node is in, or is.
fn block_node(tree: &StructureTree, mut node: StructNodeId) -> StructNodeId {
    while let "Formula" | "Link" | "Reference" | "BibEntry" | "Span" | "Quote" | "Code" = tree.role(node)
        && let Some(parent) = tree.nodes[node as usize].parent
    {
        node = parent;
    }
    node
}

/// The words of a run in the order of the text, each `[text, x, width]`, and whether they are of a formula.
fn words(paragraph: &Paragraph, run: &PositionedGlyphRun, placement: Affine) -> (Vec<Value>, bool) {
    let mut words: Vec<(String, f64, f64)> = Vec::new(); // with the left and the right end
    let mut formula = false;
    let mut clusters = PieceClusters::scratch();
    for piece in &paragraph.ops.pieces {
        let range = &run.source_range;
        if piece.glyphs.end as usize <= range.start || piece.glyphs.start as usize >= range.end {
            continue;
        }
        formula |= piece.kind == PieceKind::Formula;
        clusters.set(&paragraph.ops.glyphs, piece);
        for cluster in clusters.iter(&paragraph.ops.text[piece.text.start as usize..piece.text.end as usize]) {
            let (mut left, mut right) = (f64::INFINITY, f64::NEG_INFINITY);
            for index in cluster.glyphs.iter().map(|&index| index as usize).filter(|index| range.contains(index)) {
                let glyph = run.glyphs[index - range.start];
                let x = f64::from(glyph.x.to_px());
                left = left.min(x);
                right = right.max(x + f64::from(run.font.scale_to_px(run.font.advance(glyph.id), run.font_size).to_px()));
            }
            if cluster.text.is_empty() || left > right {
                continue;
            }
            match words.last_mut() {
                Some(word) if !word.0.ends_with(' ') || cluster.text == " " => {
                    word.0.push_str(cluster.text);
                    word.1 = word.1.min(left);
                    word.2 = word.2.max(right);
                }
                _ => words.push((cluster.text.to_owned(), left, right)),
            }
        }
    }
    let x = |x: f64| (placement * Point::new(x, 0.0)).x;
    (words.into_iter().map(|(text, left, right)| json!([text, x(left), x(right) - x(left)])).collect(), formula)
}
