"""Convert RDD2022 Pascal VOC annotations into YOLO label files.

RDD2022 ships one XML per image with absolute pixel corners; YOLO wants one
text file per image with normalised centre-form boxes and a class index. The
conversion is small but unforgiving -- a silent off-by-one here shows up much
later as a model that cannot localise anything.
"""

from dataclasses import dataclass
from xml.etree import ElementTree

from gorto_ml.classes import class_for_rdd_code, class_index


@dataclass(frozen=True, slots=True)
class VocBox:
    label: str
    xmin: float
    ymin: float
    xmax: float
    ymax: float


@dataclass(frozen=True, slots=True)
class VocAnnotation:
    filename: str
    width: int
    height: int
    boxes: list[VocBox]


def _int_child(node, name: str) -> int:
    found = node.find(name) if node is not None else None
    if found is None or found.text is None:
        return 0
    try:
        return int(float(found.text))
    except ValueError:
        return 0


def parse_voc(xml: str) -> VocAnnotation:
    """Read one VOC annotation, keeping only classes we train on."""
    root = ElementTree.fromstring(xml)

    filename_node = root.find("filename")
    filename = filename_node.text if filename_node is not None and filename_node.text else ""

    size = root.find("size")
    width = _int_child(size, "width")
    height = _int_child(size, "height")

    boxes: list[VocBox] = []

    # Without a frame size there is nothing to normalise against, so the whole
    # annotation is unusable rather than partially wrong.
    if width > 0 and height > 0:
        for obj in root.findall("object"):
            name_node = obj.find("name")
            code = name_node.text if name_node is not None and name_node.text else ""
            label = class_for_rdd_code(code)
            if label is None:
                continue

            bndbox = obj.find("bndbox")
            boxes.append(
                VocBox(
                    label=label,
                    xmin=_int_child(bndbox, "xmin"),
                    ymin=_int_child(bndbox, "ymin"),
                    xmax=_int_child(bndbox, "xmax"),
                    ymax=_int_child(bndbox, "ymax"),
                )
            )

    return VocAnnotation(filename=filename, width=width, height=height, boxes=boxes)


def to_yolo_line(box: VocBox, width: int, height: int) -> str | None:
    """Render one box as a YOLO label line, or None if it is unusable.

    Boxes are clamped to the frame: a handful of RDD annotations run a pixel or
    two past the edge, and a training run will reject the whole label file for
    a coordinate above 1.0.
    """
    if width <= 0 or height <= 0:
        return None

    # Some annotations have the corners the wrong way round.
    left, right = sorted((box.xmin, box.xmax))
    top, bottom = sorted((box.ymin, box.ymax))

    left = max(0.0, min(left, width))
    right = max(0.0, min(right, width))
    top = max(0.0, min(top, height))
    bottom = max(0.0, min(bottom, height))

    box_width = right - left
    box_height = bottom - top
    if box_width <= 0 or box_height <= 0:
        return None

    centre_x = (left + box_width / 2) / width
    centre_y = (top + box_height / 2) / height

    return (
        f"{class_index(box.label)} "
        f"{centre_x:.6f} {centre_y:.6f} "
        f"{box_width / width:.6f} {box_height / height:.6f}"
    )
