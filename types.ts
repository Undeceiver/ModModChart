import * as remapper from "https://deno.land/x/remapper@4.2.3/src/mod.ts";

export type BSBasicObject = remapper.ColorNote | remapper.Bomb | remapper.Wall
export type NoteOrBomb = remapper.ColorNote | remapper.Bomb
export type BSObject = BSBasicObject | remapper.Chain

export type CustomDataField =
{
    field: string,
    subfield: CustomDataField | undefined
}

/*
* Filter types
*/

export type Filter<T> = ((t: T) => boolean)

export type NoteFilter = Filter<remapper.ColorNote>
export type BombFilter = Filter<remapper.Bomb>
export type WallFilter = Filter<remapper.Wall>
export type ChainFilter = Filter<remapper.Chain>

export type SelectorV3<T> = ((map: remapper.V3Difficulty) => T[])

export type NoteSelectorV3 = SelectorV3<remapper.ColorNote>
export type BombSelectorV3 = SelectorV3<remapper.Bomb>
export type WallSelectorV3 = SelectorV3<remapper.Wall>
export type ChainSelectorV3 = SelectorV3<remapper.Chain>

/*
* Effect types
*/
export type Effect<T> = ((t: T) => void)

export type NoteEffect = Effect<remapper.ColorNote>
export type BombEffect = Effect<remapper.Bomb>
export type WallEffect = Effect<remapper.Wall>

/*
* Grouping
*/
export type Grouper<T,V> = ((t:T) => V)
export type StringGrouper<T> = Grouper<T,string>
export type NumberGrouper<T> = Grouper<T,number>

export type GroupEffect<T,V> = ((v:V) => Effect<T>)
export type StringGroupEffect<T> = GroupEffect<T,string>
export type NumberGroupEffect<T> = GroupEffect<T,number>

export type InterpolatedEffect<T> = ((startTime: number, endTime:number) => NumberGroupEffect<T>)

/*
* Identifying objects
*/
export type Identifier<T> = (t1: T, t2: T) => boolean

export type NoteIdentifier = Identifier<remapper.ColorNote>
export type BombIdentifier = Identifier<remapper.Bomb>
export type WallIdentifier = Identifier<remapper.Wall>

/*
* Linking objects - Objects that point to others.
*/
export type Linker<T> = ((t: T) => T[])

export type NoteLinker = Linker<remapper.ColorNote>
export type BombLinker = Linker<remapper.Bomb>
export type WallLinker = Linker<remapper.Wall>

/*
* Creating new objects
*/

// A creator always start from an original object. For simplicity, we assume the resulting objects created are of the same type.
export type CreatorV3<T> = ((t:T) => ((map: remapper.V3Difficulty) => (T[])))

/*
* Track animations
*/
export type TrackAnimationV3 = (map: remapper.V3Difficulty) => ((time: number) => Effect<remapper.TrackValue>)
export type TrackAnimationDefinition = ((duration: number, event:remapper.AnimateTrack) => void)

/*
* Geometric patterns, for an individual point in time.
* Dependence on numbers for a specific point in time goes from 0 to 1.
*/
export type PointPattern = remapper.Vec2
export type LinePattern = ((v: number) => remapper.Vec2)
export type SurfacePattern = ((v: [number, number]) => remapper.Vec2)

/*
* Now over time
*/
export type TimePattern<T> = ((time: number) => T)
export type TimePointPattern = TimePattern<PointPattern> // Spirals belong here.
export type TimeLinePattern = TimePattern<LinePattern> // Fields belong here.
export type TimeSurfacePattern = TimePattern<SurfacePattern>

/*
* Ways to sample geometric patterns.
*/
export type LineSampler = number[]
export type SurfaceSampler = [number, number][]
export type TimeSampler = [number, number] // First number is offset beat, second number is frequency (in beats).

export type TimeSamples<T> = [number,T][]
export type PointTimeSamples = TimeSamples<remapper.Vec2>

export type TimePointPatternDefinition = [number,number,number,number,number,number][] // [time,angle,xradius,yradius,xoffset,yoffset]. The path begins on the first keyframe and ends at the last keyframe.

/*
* Parameters. I may want to rewrite some of the above in terms of this in the future.
* Note that parameter types P should only contain string keys!!!
*/
// keyof P extends string - This constraint should hold, but there is no simple way to impose it.
// Instead, we create a type alias ParameterKind that is purely indicative, and is actually equal to any.
export type ParameterKind = object
export type Parameterized<P extends ParameterKind,T> = ((params: P) => T)

export type ParameterExtractor<T,P extends ParameterKind> = ((t: T) => P)