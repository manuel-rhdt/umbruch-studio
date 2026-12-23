//! The renderer of Umbruch Studio: everything `umbruch_wasm` exports, and `CpuViewer`.

use anyrender::{ImageRenderer, PaintScene};
use anyrender_vello_cpu::VelloCpuImageRenderer;
use kurbo::{Affine, Rect};
use peniko::{Color, Fill};
use serde_json::{Value, json};
use umbruch::engine::LayoutResult;
use umbruch::layout::query::QueryOptions;
use umbruch::{Document, DocumentKind, Engine, EngineConfig, LayoutOptions};
use wasm_bindgen::prelude::*;

mod text;

// links the exports of umbruch_wasm into this module
pub use umbruch_wasm::*;

/// Hands what is logged at `warn` or above to the engine call that is capturing warnings.
struct Warnings;

impl log::Log for Warnings {
    fn enabled(&self, metadata: &log::Metadata) -> bool {
        metadata.level() <= log::Level::Warn
    }
    fn log(&self, record: &log::Record) {
        if self.enabled(record.metadata()) {
            umbruch::engine::note_warning(format!("[{} {}] {}", record.level(), record.target(), record.args()));
        }
    }
    fn flush(&self) {}
}

fn error(message: impl ToString) -> JsError {
    JsError::new(&message.to_string())
}

fn to_js(values: &[Value]) -> Result<JsValue, JsError> {
    let json = serde_json::to_string(values).map_err(error)?;
    js_sys::JSON::parse(&json).map_err(|_| error("the result is not JSON"))
}

/// Lays out a document and paints its pages with Vello CPU. It needs no canvas and no GPU, so it runs in
/// a worker.
#[wasm_bindgen]
pub struct CpuViewer {
    engine: Engine,
    renderer: VelloCpuImageRenderer,
    /// The laid out document, with its pages collected.
    layout: Option<LayoutResult>,
    log: String,
}

#[wasm_bindgen]
impl CpuViewer {
    #[wasm_bindgen(constructor)]
    pub fn new() -> Result<CpuViewer, JsError> {
        // (umbruch_wasm sets a logger that does the same when one of its functions is called first)
        let _ = log::set_logger(&Warnings).map(|()| log::set_max_level(log::LevelFilter::Warn));
        let config = EngineConfig { system_fonts: false, font_dirs: Vec::new(), resource_root: None };
        Ok(CpuViewer {
            engine: Engine::new(config).map_err(error)?,
            renderer: VelloCpuImageRenderer::new(1, 1),
            layout: None,
            log: String::new(),
        })
    }

    /// Lays out an HTML document and returns the number of pages. If it throws, the document that was
    /// loaded before is still there.
    pub fn load(&mut self, html: &str) -> Result<usize, JsError> {
        let document = Document::new(html, DocumentKind::Html);
        let (mut warnings, result) = umbruch::engine::capture_warnings(|| {
            let mut layout = self.engine.layout(&document, &LayoutOptions::default())?;
            layout.print_pages();
            Ok(layout)
        });
        // the characters without a font are not among the warnings, umbruch reports them on their own
        warnings.extend(result.as_ref().ok().and_then(LayoutResult::missing_glyphs_report));
        self.log = warnings.join("\n");
        let layout: LayoutResult = result.map_err(|e: umbruch::Error| error(e))?;
        let count = layout.pages().map_or(0, |pages| pages.pages.len());
        self.layout = Some(layout);
        Ok(count)
    }

    /// The warnings of the last `load`, and the characters that no font had.
    #[wasm_bindgen(getter)]
    pub fn log(&self) -> String {
        self.log.clone()
    }

    /// `[width, height]` of a page in CSS pixels (96 per inch).
    pub fn page_size(&self, index: usize) -> Result<Vec<f32>, JsError> {
        let page = self.loaded()?.pages().and_then(|pages| pages.pages.get(index)).ok_or_else(|| error("no such page"))?;
        Ok(vec![page.width.to_px(), page.height.to_px()])
    }

    /// The elements that match the CSS `selector` and where they were put, with the values of `attributes`
    /// (the same as `Server.layout` with `query.select`).
    pub fn query(&self, selector: &str, attributes: Vec<String>, lines: bool) -> Result<JsValue, JsError> {
        to_js(&self.loaded()?.query(selector, &QueryOptions { attributes, lines }).map_err(error)?)
    }

    /// The links of the document, the same as in its PDF: `{page, x, y, width, height, href, target?}` for each
    /// line that a link is on, in CSS pixels from the top left of the page. A link into the document has a
    /// `target`, `{page, x, y}`; the `href` of a footnote call is its label and not an address.
    pub fn links(&self) -> Result<JsValue, JsError> {
        let pages = self.loaded()?.pages().ok_or_else(|| error("no document is loaded"))?;
        let links: Vec<Value> = pages.hyperlinks.iter().map(|link| {
            let mut found = json!({
                "page": link.page,
                "x": link.rect.x.to_px(), "y": link.rect.y.to_px(),
                "width": link.rect.width.to_px(), "height": link.rect.height.to_px(),
                "href": link.href,
            });
            if let Some(target) = &link.destination {
                found["target"] = json!({ "page": target.page, "x": target.x.to_px(), "y": target.y.to_px() });
            }
            found
        }).collect();
        to_js(&links)
    }

    /// The text of a page in the order in which it is painted, a run of glyphs after the other:
    /// `{block, formula, y, size, words: [[text, x, width], ...], node, role, slot}`, in CSS pixels from the top
    /// left of the page, `y` being the baseline. A word has the space after it. `block` tells the paragraphs of the
    /// page apart. The rest is from the structure tree of the PDF, and is not there for text without a tag: the `node`
    /// of the paragraph, cell or heading (the same for the parts of a paragraph on two pages) and its `role`, and the
    /// `slot`, which counts the pieces of text in the order of the document.
    /// Page numbers and running heads are left out, and so is text that is not horizontal or in an image.
    pub fn text(&self, index: usize) -> Result<JsValue, JsError> {
        let pages = self.loaded()?.pages().ok_or_else(|| error("no document is loaded"))?;
        let page = pages.pages.get(index).ok_or_else(|| error("no such page"))?;
        to_js(&text::runs(page, pages))
    }

    /// The loaded document as a PDF, made from the layout that is already there.
    pub fn pdf(&mut self) -> Result<Vec<u8>, JsError> {
        let layout = self.layout.as_mut().ok_or_else(|| error("no document is loaded"))?;
        let mut pdf = Vec::new();
        layout.write_pdf(&umbruch::engine::RenderOptions::default(), &mut pdf).map_err(error)?;
        Ok(pdf)
    }

    /// Paints a `width` x `height` rectangle of a page on white, as RGBA (every pixel is opaque). `scale` is
    /// device pixels per CSS pixel, and (`x`, `y`) is the top left corner of the rectangle in device pixels
    /// from the top left of the page.
    pub fn render_region(&mut self, index: usize, scale: f64, x: f64, y: f64, width: u32, height: u32) -> Result<Vec<u8>, JsError> {
        if !(scale > 0.0 && scale.is_finite()) {
            return Err(error("the scale must be greater than zero"));
        }
        let side = 1..=u32::from(u16::MAX);
        if !side.contains(&width) || !side.contains(&height) {
            return Err(error("the region must be between 1 and 65535 pixels on each side"));
        }
        let pages = self.layout.as_ref().and_then(LayoutResult::pages).ok_or_else(|| error("no document is loaded"))?;
        let page = pages.pages.get(index).ok_or_else(|| error("no such page"))?;
        let transform = Affine::translate((-x, -y)) * Affine::scale(scale);
        let area = Rect::new(0.0, 0.0, f64::from(width), f64::from(height));
        let mut pixels = Vec::new();
        let mut result = Ok(());
        self.renderer.resize(width, height);
        self.renderer.render_to_vec(
            |scene| {
                scene.fill(Fill::NonZero, Affine::IDENTITY, Color::WHITE, None, &area, Default::default());
                result = umbruch::paint::paint_page(page, scene, &pages.font_map, transform);
            },
            &mut pixels,
        );
        result.map_err(error)?;
        Ok(pixels)
    }
}

impl CpuViewer {
    fn loaded(&self) -> Result<&LayoutResult, JsError> {
        self.layout.as_ref().ok_or_else(|| error("no document is loaded"))
    }
}
