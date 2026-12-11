from typing import Literal
from pydantic import BaseModel, ConfigDict, Field, model_validator

ModelKey = Literal['6bit', '8bit', 'pup4bit', 'pup8bit']
class Generation(BaseModel):
    model_config = ConfigDict(extra='forbid')
    prompt: str = Field(min_length=1, max_length=12000)
    model: Literal['6bit', '8bit'] = '6bit'
    width: int = Field(default=1024, ge=256, le=2048, multiple_of=16)
    height: int = Field(default=768, ge=256, le=2048, multiple_of=16)
    steps: int = Field(default=16, ge=1, le=50)
    seed: int | None = Field(default=None, ge=0, le=4294967295)
    low_memory: bool = True
    upsampler: Literal['4bit', '8bit'] | None = None
    inputs: list[str] = Field(default_factory=list, max_length=10)
    @model_validator(mode='after')
    def limits(self):
        self.prompt = self.prompt.strip()
        if not self.prompt:
            raise ValueError('Введите описание изображения')
        if self.width * self.height > 2097152:
            raise ValueError('Максимум 2 мегапикселя на этом профиле памяти')
        return self

class Settings(BaseModel):
    model_config = ConfigDict(extra='forbid')
    language: Literal['ru'] = 'ru'
    theme: Literal['system', 'dark', 'light'] = 'system'
    output_folder: str = ''
    export_format: Literal['png', 'jpeg', 'webp'] = 'png'
    width: int = Field(default=1024, ge=256, le=2048, multiple_of=16)
    height: int = Field(default=768, ge=256, le=2048, multiple_of=16)
    steps: int = Field(default=16, ge=1, le=50)
    low_memory: bool = True
    seed: int | None = Field(default=None, ge=0, le=4294967295)

class Favorite(BaseModel):
    favorite: bool
class Download(BaseModel):
    model: ModelKey
class Template(BaseModel):
    name: str = Field(min_length=1, max_length=80)
    prompt: str = Field(min_length=1, max_length=12000)
