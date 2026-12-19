"""Shared, bounded story composition data for the web and native editors."""

from __future__ import annotations

from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator

StoryColor = Annotated[str, Field(pattern=r"^#[0-9a-fA-F]{6}(?:[0-9a-fA-F]{2})?$")]


class StoryLayer(BaseModel):
    model_config = ConfigDict(populate_by_name=True, extra="forbid", allow_inf_nan=False)

    id: Annotated[str, Field(min_length=1, max_length=80)]
    x: Annotated[float, Field(ge=-2, le=3)] = 0.5
    y: Annotated[float, Field(ge=-2, le=3)] = 0.5
    scale: Annotated[float, Field(ge=0.05, le=10)] = 1
    rotation: Annotated[float, Field(ge=-3600, le=3600)] = 0
    z_index: Annotated[int, Field(ge=-1000, le=1000, alias="zIndex")] = 0


class StoryTextLayer(StoryLayer):
    type: Literal["text"]
    text: Annotated[str, Field(min_length=1, max_length=2000)]
    color: StoryColor = "#ffffff"
    align: Literal["left", "center", "right"] = "center"


class StoryEmojiLayer(StoryLayer):
    type: Literal["sticker"]
    sticker_type: Literal["emoji"] = Field(default="emoji", alias="stickerType")
    value: Annotated[str, Field(min_length=1, max_length=64)]


StoryCompositionLayer = Annotated[StoryTextLayer | StoryEmojiLayer, Field(discriminator="type")]


class StoryEditor(BaseModel):
    model_config = ConfigDict(populate_by_name=True, extra="forbid", allow_inf_nan=False)

    type: Literal["TEXT", "IMAGE", "VIDEO"]
    text: Annotated[str, Field(max_length=2000)] = ""
    background_color: StoryColor = Field(default="#202028", alias="backgroundColor")
    visibility: Literal["PUBLIC", "FOLLOWERS"] = "PUBLIC"
    layers: Annotated[list[StoryCompositionLayer], Field(max_length=24)] = Field(
        default_factory=list
    )

    @model_validator(mode="after")
    def validate_composition(self) -> StoryEditor:
        ids = [layer.id for layer in self.layers]
        if len(set(ids)) != len(ids):
            raise ValueError("Слои истории должны иметь разные идентификаторы")
        if self.type == "TEXT" and not self.text.strip() and not self.layers:
            raise ValueError("Добавьте текст или слой истории")
        if len(self.model_dump_json(by_alias=True).encode("utf-8")) > 48 * 1024:
            raise ValueError("История содержит слишком много текста в слоях")
        return self
