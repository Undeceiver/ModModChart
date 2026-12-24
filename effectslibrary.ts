import { Effect, NoteEffect, BombEffect, WallEffect, BSBasicObject, NoteOrBomb, CreatorV3, GroupEffect, NumberGroupEffect, TrackAnimationDefinition, InterpolatedEffect, TimePointPattern, PointTimeSamples, TimeSampler, TimeLinePattern, BSObject, Linker } from "./types.ts";
import * as effects from "./effects.ts"
import * as groups from "./groups.ts"
import * as geometry from "./geometricpatterns.ts"
import { constFunction, degreesToRadians, fromVanillaToNEX, fromVanillaToNEY, interpolateRotation, randomTrackName } from "./util.ts"
import * as remapper from "https://deno.land/x/remapper@4.2.3/src/mod.ts";
import * as util from "./util.ts"
import { copyObjectV3, createBombsV3, createNotesV3, createWallsV3, effectOnFakeV3, noCreationV3, parameterizeCreationV3, parameterizeCreationByFieldV3 } from "./creation.ts";
import { createAndEffectV3, createWithEffectV3, customDataField, filterEffect, runVoidEffect } from "./functions.ts";
import { noteColorFilter } from "./filters.ts";

// This file is sorted alphabetically

export function alternatingEffect<T extends BSBasicObject>(startTime: number, period: number, changeTime:number, effectBefore:Effect<T>, effectAfter:Effect<T>): Effect<T>
{
    const interpolatedEf = (start: number, end: number) => (time: number) => 
    {
        if(time < changeTime)
        {
            return effectBefore
        }
        else
        {
            return effectAfter
        }
    }

    return periodicEffect(startTime,period,interpolatedEf)
}

export function assignPlayerToTrackV3(map: remapper.V3Difficulty, track: remapper.TrackValue): Effect<void>
{
    return function()
    {
        remapper.assignPlayerToTrack(map,
            {
                "beat":0,
                "track":track[0]
            })        
    }
}

// Will override dissolve and dissolve arrow, so if you have functions for those, do this manually / some other way.
export function autoVanish(threshold = 0.505): Effect<remapper.ColorNote | remapper.Bomb | remapper.Chain>
{
    const dissolve = effects.animateDissolve([[1,0],[1,0.5],[0,threshold]])
    const dissolveArrow = effects.animateDissolveArrow([[1,0],[1,0.5],[0,threshold]])

    return effects.combineEffects([dissolve,dissolveArrow])
}

// The resulting line pattern uses values between 0 (minAngle) to 1 (maxAngle)
export function bombFieldEllipse(minAngle:(v:number) => number=constFunction(0), maxAngle:(v:number) => number=constFunction(360), 
    xradius:(v:number) => number=constFunction(2.25), yradius:(v:number) => number=constFunction(1.5),
    xoffset:(v:number) => number=constFunction(0), yoffset:(v:number) => number=constFunction(1.25)): TimeLinePattern
{
    const bombxoffset = -0.5
    const bombyoffset = 0

    return function(time: number)
    {
        const minAngleT = minAngle(time)
        const maxAngleT = maxAngle(time)
        const xradiusT = xradius(time)
        const yradiusT = yradius(time)
        const xoffsetT = xoffset(time)
        const yoffsetT = yoffset(time)

        return function(v: number)
        {
            const angle = minAngleT + v*(maxAngleT - minAngleT)
            const x = bombxoffset + xoffsetT + xradiusT*Math.cos(degreesToRadians(angle))
            const y = bombyoffset + yoffsetT + yradiusT*Math.sin(degreesToRadians(angle))

            return [x,y]
        }
    }
}

// direction horizontally mirrors the spiral
export function bombSpiral(startTime: number, endTime: number, startAngle: number, period: number, direction: number, bombDist = 0.125, xradius = 2, yradius = 1.5, xoffset = 0, yoffset = 1.25): PointTimeSamples
{
    const pattern : TimePointPattern = function(time: number)
    {
        const moduloTime = time - startTime
        const angle = degreesToRadians(startAngle) + 2*Math.PI*moduloTime/period
        const x = xoffset + direction*xradius*Math.cos(angle)
        const y = yoffset + yradius*Math.sin(angle)

        return [x,y]
    }

    const sampler : TimeSampler = geometry.timeSampler(startTime, bombDist)

    return geometry.sampleTime(pattern,sampler,startTime,endTime)
}

export function bombSpiralPlace(startTime: number, endTime: number, startAngle: number, period: number, direction: number, bombDist = 0.125, xradius = 2, yradius = 1.5, xoffset = 0, yoffset = 1.25, fake = false): CreatorV3<remapper.Bomb>
{
    const samples = bombSpiral(startTime,endTime,startAngle,period,direction,bombDist,xradius,yradius,xoffset,yoffset)

    return geometry.placeBombs(samples)
}

export function chonky<T extends NoteOrBomb>(scale = 1.25): Effect<T>
{
    return effects.animateScale([[scale,scale,scale,0],[scale,scale,scale,1]])
}

// Position must have been initialized
// width is on either side
export function closingWall(startTime: number, startWidth: number, endTime: number, endWidth: number, wallWidth = 0.5): Effect<remapper.Wall>
{
    return interpolateEffect(startTime, startWidth, endTime, endWidth, 
        function(width: number)
        {
            return effects.parameterizeEffect(
                function(wall: remapper.Wall)
                {
                    const width_ef = effects.setScale([wallWidth,wall.height,wall.duration*wall.implicitNoteJumpMovementSpeed])
                    let pos_ef
                    if(wall.x < 0)
                    {
                        pos_ef = effects.setCoordinates([-width,wall.y])
                    }
                    else
                    {
                        pos_ef = effects.setCoordinates([width-wallWidth,wall.y])
                    }

                    return effects.combineEffects([pos_ef,width_ef])
                })
        })        
}

// Creates a tower in the same direction as a certain note, starting from it and in the same angle.
// For this to work properly, use direction 3 (pointing right) and angle offset (vanilla).
// Make sure to have initialized the position of the source note, as it only reads the precision position.
export function createTower(nextra = 2, fake = false): CreatorV3<remapper.ColorNote>
{
    const notesize = 1.1

    //const nogravity = effects.disableNoteGravity()
    //const nolook = effects.disableNoteLook()

    //const jointef = combineEffects([nogravity,nolook])
    
    const setDirectionEf = effects.parameterizeEffect(function(t: remapper.ColorNote)
    {
        const [dir,remainder] = util.getClosestDirection(t.angleOffset)    
        const setDirectionEf = effects.setCutDirection(dir)      
        const setAngleEf = effects.setAngle(remainder)

        return effects.combineEffects([setDirectionEf,setAngleEf])
    })    

    //const jointef = effects.combineEffects([setDirectionEf,nogravity,nolook])
    const jointef = effects.combineEffects([setDirectionEf])

    return createAndEffectV3(parameterizeCreationV3(function(note: remapper.ColorNote)
    {
        const [dir,remainder] = util.getClosestDirection(note.angleOffset)    
        const dirVec = util.getDiscreteDirectionVector(dir)

        const angle = degreesToRadians(note.angleOffset)
        //console.log("angle:"+angle)
        const startPos = note.coordinates ?? [0,0]
        //console.log("startPos:"+startPos)
        const startX = note.x
        const startY = note.y

        const groupEffect: NumberGroupEffect<remapper.ColorNote> = function(v: number)
        {            
            const targetX = startPos[0] + notesize*(v+1)*Math.cos(angle)
            //console.log("cos:" + Math.cos(angle))
            //console.log("targetX:" + targetX)
            const targetY = startPos[1] + notesize*(v+1)*Math.sin(angle)
            //console.log("sin:" + Math.sin(angle))
            //console.log("targetY:" + targetX)

            const targetPos = [targetX,targetY] as remapper.Vec2

            const setPos = effects.setCoordinates(targetPos)
            const setX = effects.setX(startX+(v+1)*dirVec[0])           
            const setY = effects.setY(startY+(v+1)*dirVec[1])

            return effects.combineEffects([setPos,setX,setY,jointef])
        }       

        return copyObjectV3(nextra,groupEffect,fake)
    }),jointef)
}

export function curveIn<T extends BSBasicObject>(startYaw: number, finalYaw = 0, finalTime = 0.5, easing:remapper.EASE="easeInExpo"): Effect<T>
{
    const worldRotation: remapper.ComplexPointsVec3 = [[0,startYaw,0,0],[0,finalYaw,0,finalTime,easing]]

    return effects.animateWorldRotation(worldRotation)
}

export function dissolveIn<T extends BSBasicObject>(startTime = 0, startDissolve = 0, endTime = 0.35, endDissolve = 1): NoteEffect
{
    const dissolve:remapper.ComplexPointsLinear = [[startDissolve,startTime],[endDissolve,endTime]]

    const dissolveAnimation = effects.animateDissolve(dissolve)
    const dissolveArrowAnimation = effects.animateDissolveArrow(dissolve)

    return effects.combineEffects([dissolveAnimation,dissolveArrowAnimation])
}

export function dissolveOut<T extends BSBasicObject>(startTime = 0.5, startDissolve = 1, endTime = 0.75, endDissolve = 0): NoteEffect
{
    const dissolve:remapper.ComplexPointsLinear = [[startDissolve,startTime],[endDissolve,endTime]]

    const dissolveAnimation = effects.animateDissolve(dissolve)
    const dissolveArrowAnimation = effects.animateDissolveArrow(dissolve)

    return effects.combineEffects([dissolveAnimation,dissolveArrowAnimation])
}

// Must initialize position before
export function easyDodge(move = 0.25): Effect<remapper.Wall>
{
    return effects.parameterizeEffect(
        function(wall: remapper.Wall)
        {
            if(wall.x >= 2 && wall.x < 3)
            {
                return effects.addCoordinates([move,0])
            }
            else if(wall.x + wall.width <= 2 && wall.x + wall.width > 1)
            {
                return effects.addCoordinates([-move,0])
            }
            else
            {
                return effects.addCoordinates([0,0])
            }
        })
}

// Create fake copies, apply the effect on them, and then make the original ones invisible.
export function fakeEffect<T extends NoteOrBomb>(effect: Effect<T>): CreatorV3<T>
{
    const invisible_ef = invisible()    

    const creator = effectOnFakeV3(effect)

    return function(t: T)
    {
        const created = creator(t)
        invisible_ef(t)
        
        return created
    }
}

export function floatDown<T extends BSBasicObject>(dist: number, end: number, easing:remapper.EASE="easeOutCirc"): Effect<T>
{
    const position: remapper.ComplexPointsVec3 = [[0,dist,0,0],[0,0,0,end,easing]]

    return effects.animatePosition(position)
}

export function heartbeat<T extends BSBasicObject>(startProp = 0.1, endProp = 0.5, startScale = 0, endScale = 1.1): Effect<T>
{
    const sequence : remapper.ComplexPointsVec3 = [
        [startScale,startScale,1,0],
        [startScale,startScale,1,startProp],
        [endScale,endScale,1,endProp,"easeOutElastic"],
        [1,1,1,0.5,"easeOutCirc"]
    ]

    return effects.animateScale(sequence)
}

// freq is measured in beats, and it lasts for as long as the original wall lasts
// total is measured in lanes
export function increasingWall(dir: number, freq = 0.1, total = 0.25): CreatorV3<remapper.Wall>
{    
    //console.log("Creating increasing wall with dir:" + dir)        

    return parameterizeCreationV3(
        function(wall: remapper.Wall): CreatorV3<remapper.Wall>
        {
            const n = wall.duration/freq

            const reduceDur: Effect<remapper.Wall> = effects.setDuration(freq)

            reduceDur(wall)

            const groupEffect: NumberGroupEffect<remapper.Wall> = function(v: number)
            {
                const i = v+1
                const initpos = effects.initializePosition()
                const peri = total*i
                const displace: Effect<remapper.Wall> = effects.addCoordinates([dir*peri/n,0])
                const displaceTime: Effect<remapper.Wall> = effects.addBeat(i*freq)
                const reduceDur: Effect<remapper.Wall> = effects.setDuration(freq)

                return effects.combineEffects([initpos,displace,reduceDur,displaceTime])
            }

            //console.log("Creating increasing wall with duration: " + duration +  " and n: " + n)
            
            return copyObjectV3(n,groupEffect)
        })
}

export function initializePlayerRotation(map: remapper.V3Difficulty, worldRotation: remapper.ComplexPointsVec3, duration = 2): void
{
    const rotationDefinition = effects.animateRotationTrack(worldRotation)
    const rotationAnimation = effects.animateTrack(duration,rotationDefinition)

    rotationAnimation(map)(0)(playerTrack())    
}

export function initializePlayerTrack(map: remapper.V3Difficulty): void
{
    runVoidEffect(assignPlayerToTrackV3(map,playerTrack()))
}

export function interpolateHJD<T extends BSObject>(startTime: number, startValue: number, endTime: number, endValue: number): Effect<T>
{
    return effects.parameterizeEffect(
        function(t: T)
        {
            const value = startValue + (endValue - startValue)*(t.beat-startTime)/(endTime - startTime)

            return effects.setHJD(value)
        }
    )
}

export function interpolateNJS<T extends BSObject>(startTime: number, startValue: number, endTime: number, endValue: number): Effect<T>
{
    return interpolateValue("noteJumpMovementSpeed",startTime,startValue,endTime,endValue)
}

export function interpolateEffect<T extends BSObject>(startTime: number, startValue: number, endTime: number, endValue: number, effect: GroupEffect<T,number>): Effect<T>
{
    return effects.parameterizeEffectByField("beat",
        function(time: number)
        {
            const value = startValue + (endValue - startValue)*(time-startTime)/(endTime - startTime)
            
            return effect(value)
        }
    )
}

export function interpolateEffectByArgument<T>(startInput: number, startValue: number, endInput: number, endValue: number, input: number, effect: GroupEffect<T,number>): Effect<T>
{
    const value = startValue + (endValue - startValue)*(input-startInput)/(endInput - startInput)
    
    return effect(value)
}

// Smooths a value between a start value and an end value over a certain time range
// Note the effect can, in principle, also be extrapolated to stuff outside. Use at own risk.
export function interpolateValue<T extends BSObject>(field: keyof T, startTime: number, startValue: number, endTime: number, endValue: number): Effect<T>
{
    return effects.parameterizeEffect(
        function(t: T)
        {
            const value = startValue + (endValue - startValue)*(t.beat-startTime)/(endTime - startTime)

            return effects.setValueEffect(field, value as T[keyof T])
        }
    )
}

export function invisible<T extends remapper.ColorNote | remapper.Bomb | remapper.Chain>(): Effect<T>
{
    const dissolve = effects.animateDissolve([[0,0],[0,1]])
    const dissolveArrow = effects.animateDissolveArrow([[0,0],[0,1]])

    return effects.combineEffects([dissolve,dissolveArrow])
}

export function maybeCreate<T>(probability: ((t: T) => number), creator: CreatorV3<T>): CreatorV3<T>
{
    return function(t: T)
    {
        return function(map: remapper.V3Difficulty)
        {
            if(Math.random() < probability(t))
            {
                return creator(t)(map)
            }
            else
            {
                return []
            }
        }        
    }
}

export function maybeEffect<T>(probability: ((t: T) => number), effect: Effect<T>): Effect<T>
{
    return function(t: T)
    {
        if(Math.random() < probability(t))
        {
            effect(t)
        }
    }
}

// Making notes appear without any spawn hint.
// It appears at the JD on its HJD and then moves at the NJS. If you also want to modify that, modify it separately.
export function noSpawn<T extends remapper.ColorNote>(disableLook: boolean = false): Effect<T>
{
    const dissolve: remapper.ComplexPointsLinear = [[0,0],[0,0.01],[1,0.0101]]
    const dissolveArrow: remapper.ComplexPointsLinear = [[0,0],[0,0.01],[1,0.0101]]

    const dissolveAnimation: Effect<remapper.ColorNote> = effects.animateDissolve(dissolve)
    const dissolveArrowAnimation: Effect<remapper.ColorNote> = effects.animateDissolveArrow(dissolveArrow)

    const disableSpawnEffect: Effect<remapper.ColorNote> = effects.disableSpawnEffect()
    const disableNoteLook: Effect<remapper.ColorNote> = effects.disableNoteLook()
    const disableNoteGravity: Effect<remapper.ColorNote> = effects.disableNoteGravity()

    const disableFlip: Effect<remapper.ColorNote> = effects.disableFlip()

    let efs = [dissolveAnimation,dissolveArrowAnimation,disableSpawnEffect,disableNoteGravity,disableFlip]

    if(disableLook)
    {
        efs.push(disableNoteLook)
    }
    
    return effects.combineEffects(efs)

}

// Creates an offset position track animation that sets the position to the exact values indicated in the keyframes provided by compensating for the natural movement of the note.
// The last keyframe should be t < 0.5, and this adds a final keyframe at t = 0.5 that sets the offsets to 0, basically easing into a normal movement when the objects get close to the player.
// Note this only accounts for z movement, not for floating!
export function offsetFixedPositionAnimation(position: remapper.ComplexPointsVec3, bpm: number, defaultNjs: number, finalEase: remapper.EASE = "easeLinear"): Effect<BSBasicObject>
{
    return effects.parameterizeEffect(function(t: BSBasicObject)
    {        
        const zFunction = util.beatsToZDistance(t.noteJumpMovementSpeed ?? defaultNjs,bpm)
        const hjd = t.halfJumpDuration

        const result: remapper.ComplexPointsVec3 = position.map(function(keyframe)
        {
            const newKeyframe = structuredClone(keyframe)

            const keyframeBeat = newKeyframe[3]
            
            newKeyframe[2] = newKeyframe[2] - zFunction(hjd*(1-keyframeBeat/0.5))

            return newKeyframe
        })        

        result.push([0,0,0,0.5,finalEase])

        return effects.animatePosition(result)
    })    
}

// Must have initialized position before.
// widths are additive values. Left hand to the left, right hand to the right.
export function openOrClose(startTime: number, endTime: number, startWidth = 0, endWidth = 1): Effect<remapper.ColorNote>
{
    return effects.parameterizeEffect(
        function(note: remapper.ColorNote)
        {        
            const width = startWidth + (endWidth - startWidth)*(note.beat-startTime)/(endTime - startTime)        

            const leftEffect = effects.addCoordinates([-width,0])
            const rightEffect = effects.addCoordinates([width,0])

            return filterEffect(noteColorFilter(remapper.NoteColor.RED),leftEffect,rightEffect)
        })
}

// finalTime is a proportion of the spawn animation
export function oscillateCurveIn<T extends BSBasicObject>(startTime: number, period: number, amplitude: number, finalYaw = 0, finalTime = 0.5, easing:remapper.EASE="easeInExpo"): Effect<T>
{
    const groupEffect = 
        function(angle: number)
        {
            return curveIn(angle,finalYaw,finalTime,easing)
        }

    return oscillateEffect(startTime,period,amplitude,groupEffect)
}

// Starts on the negative extreme
// period is measured in beats
export function oscillateEffect<T extends BSBasicObject>(startTime: number, period: number, amplitude: number, effect: GroupEffect<T,number>): Effect<T>
{
    return effects.parameterizeEffectByField("beat",
        function(time: number)
        {
            const value = -amplitude*Math.cos((time-startTime)*2*Math.PI/period)

            return effect(value)
        }
    )
}

export function oscillateEffectByArgument<T extends BSBasicObject>(startInput: number, period: number, amplitude: number, input:number, effect: GroupEffect<T,number>): Effect<T>
{
    const value = -amplitude*Math.cos((input-startInput)*2*Math.PI/period)
    
    return effect(value)
}

export function oscillateYaw(map: remapper.V3Difficulty, startTime: number, endTime: number, period: number, amplitude: number): void
{
    const keyframes: remapper.ComplexPointsVec3 = [[0,-amplitude,0,0],[0,0,0,0.25,"easeInSine"],[0,amplitude,0,0.5,"easeOutSine"],[0,0,0,0.75,"easeInSine"],[0,-amplitude,0,1,"easeOutSine"]]    

    const def:TrackAnimationDefinition = 
        function(duration, event)
        {
            event.animation.rotation = keyframes
        }

    const worldRotationEffect = effects.animateTrack(period,def)

    for(let time = startTime; time < endTime; time += period)
    {
        worldRotationEffect(map)(time)(playerTrack())
    }
}

export function periodicEffect<T extends BSBasicObject>(startTime: number, period: number, effect: InterpolatedEffect<T>): Effect<T>
{
    return effects.parameterizeEffectByField("beat",
        function(time: number)
        {
            const moduloTime = (time - startTime + period*10000) % period
            
            return effect(0, period)(moduloTime)
        }
    )
}

export function playerTrack(): remapper.TrackValue
{
    return "player"
}

// Making notes "pop" then start moving
// It pops at the JD on its HJD and then moves at the NJS. If you also want to modify that, modify it separately.
export function popObject<T extends remapper.ColorNote | remapper.Bomb>(): Effect<T>
{
    const dissolve: remapper.ComplexPointsLinear = [[0,0],[0,0.01],[1,0.0101]]
    const dissolveArrow: remapper.ComplexPointsLinear = [[0,0],[0,0.01],[1,0.0101]]

    const dissolveAnimation: Effect<T> = effects.animateDissolve(dissolve)
    const dissolveArrowAnimation: Effect<T> = effects.animateDissolveArrow(dissolveArrow)

    const disableGravity: Effect<T> = effects.disableNoteGravity()
    const disableSpawnEffect: Effect<T> = effects.disableSpawnEffect()
    //const disableNoteLook: Effect<T> = effects.disableNoteLook()

    return effects.combineEffects([dissolveAnimation,dissolveArrowAnimation,disableGravity,disableSpawnEffect])
}

// Must have initialized position and scale
export function pushIn<T extends BSBasicObject>(groupName: string, direction: number, hjdIncrease = 1, slideDist = 8, slideEnd = 0.2): Effect<T>
{
    const hjdEf = effects.addHJD(hjdIncrease)
    const positionFn = function(push: number): Effect<BSBasicObject> { return effects.addCoordinates([direction*push,0] as remapper.Vec2)}
    const positionEf = groups.groupEffect(groups.customDataGrouper(groupName),positionFn)
    //const widthFn = function(push: number): Effect<remapper.Wall> { return effects.addScale([pushFactor*push,0,0] as remapper.Vec3)}
    //const widthEf = groups.groupEffect(groups.customDataGroup(),widthFn,groupName)
    const slideEf = slideIn(-1*direction*slideDist,slideEnd)

    const wallEff = effects.combineEffects([hjdEf,positionEf,slideEf])
    const noteEff = effects.combineEffects([hjdEf,positionEf,slideEf])

    return function(t: T)
        {
            if(t instanceof remapper.Wall)
            {
                wallEff(t)
            }
            else
            {
                noteEff(t)
            }
        }
}

// "Queueing" notes.
// Put at a distance, then move in.
// steps includes the final step being when the player can hit it
// stepTime is a proportion of the stepDuration, and it indicates the time the notes do not move
export function queueObject<T extends remapper.ColorNote | remapper.Bomb>(stepDistance = 6, stayTime = 0.2, steps = 2, jumpTime = 0.25): Effect<T>
{
    const playDist = 1
    const gone = -10
    const stepDuration = jumpTime/(steps-1+stayTime)

    const swing = [0,0,playDist,0.5]
    const end = [0,0,playDist-stepDistance,0.5+stepDuration]
    const postend = [0,0,playDist+gone,1]

    const stepArray = []
    for(let i = 0; i < steps; i++)
    {
        const stepStart = [0,0,playDist+stepDistance*(steps-i),0.01+stepDuration*i]
        const stepEnd = [0,0,playDist+stepDistance*(steps-i),0.01+stepDuration*(i+stayTime)]

        stepArray.push(stepStart)
        stepArray.push(stepEnd)
    }
    stepArray.push(swing)
    stepArray.push(end)
    stepArray.push(postend)
    const definitePosition: remapper.ComplexPointsVec3 = stepArray as remapper.ComplexPointsVec3

    //const dissolve: remapper.KeyframesLinear = [[0,0],[0,0.01],[1,0.0101]]
    //const dissolveArrow: remapper.KeyframesLinear = [[0,0],[0,0.01],[1,0.0101]]

    const posAnimation: Effect<T> = effects.animateDefinitePosition(definitePosition)
    //const dissolveAnimation: Effect<T> = effects.animateDissolve(dissolve)
    //const dissolveArrowAnimation: Effect<T> = effects.animateDissolveArrow(dissolveArrow)

    //const disableGravity: Effect<T> = effects.disableNoteGravity() // THIS CAUSES BUGS
    //const disableSpawnEffect: Effect<T> = effects.disableSpawnEffect()
    //const disableNoteLook: Effect<T> = effects.disableNoteLook()

    return effects.combineEffects([posAnimation])        
}

export function randomRotate<T extends BSBasicObject>(minPitch: number, maxPitch: number, minYaw: number, maxYaw: number, minRoll: number, maxRoll: number, startP = 0, endP = 1): Effect<T>
{
    const pitch = minPitch+Math.random()*(maxPitch-minPitch)
    const yaw = minYaw+Math.random()*(maxYaw-minYaw)
    const roll = minRoll+Math.random()*(maxRoll-minRoll)

    const rotation : remapper.ComplexPointsVec3 = [[0,0,0,startP],[pitch,yaw,roll,endP]]

    const finalRotation = interpolateRotation(rotation)

    return effects.animateLocalRotation(finalRotation)
}

// end is a proportion of the spawn animation
export function rollIn<T extends BSBasicObject>(extraHJD: number, end:number = 0.5, easing:remapper.EASE="easeOutQuad"): Effect<T>
{
    const hjdEf = effects.addHJD(extraHJD)    
    return effects.parameterizeEffect(
        (object: BSBasicObject) =>
        {            
            const njs = object.implicitNoteJumpMovementSpeed
            const dist = njs*extraHJD
            const position: remapper.ComplexPointsVec3 = [[0,0,-dist,0],[0,0,0,end,easing]]

            const animateEf = effects.animatePosition(position)
            return effects.combineEffects([animateEf,hjdEf])
        }
    )    
}

export function rollGroupsIn<T extends BSBasicObject>(beatsPerBeat = 0.8, frequency = 1, offset = 0, rollInEnd = 0.5, easing:remapper.EASE="easeOutQuad"): Effect<T>
{    
    const fn = function(time: number): Effect<T> { return rollIn(time*beatsPerBeat, rollInEnd, easing) }
    return groups.groupEffect(groups.timeGrouper(frequency,offset),fn)
}

// end is a proportion of the spawn animation
export function slideIn<T extends BSBasicObject>(dist: number, end: number, easing:remapper.EASE="easeLinear"): Effect<T>
{
    const position: remapper.ComplexPointsVec3 = [[dist,0,0,0],[0,0,0,end,easing]]

    return effects.animatePosition(position)
}

export function small<T extends NoteOrBomb>(scale = 0.8): Effect<T>
{
    return effects.animateScale([[scale,scale,scale,0],[scale,scale,scale,1]])
}

// linker should link backwards, linking each element to the element that makes it spawn
export function spawnInSync<T extends BSBasicObject>(linker: Linker<T>): Effect<T>
{
    return function(t: T)
    {
        const spawners = linker(t)        

        if(spawners.length == 0)
        {
            return
        }

        const spawnBeat = Math.min.apply(null,spawners.map((spawner) => spawner.beat))

        const beatDiff = t.beat - spawnBeat

        if(beatDiff <= 0)
        {
            return
        }
        
        const hjdeffect = effects.setHJD(beatDiff)

        hjdeffect(t)
    }
}

export function spawnGroups<T extends BSBasicObject>(beatsPerBeat = 0.8, frequency = 1, offset = 0): Effect<T>
{    
    const fn = function(time: number): Effect<T> { return effects.addHJD(time*beatsPerBeat) }
    return groups.groupEffect(groups.timeGrouper(frequency,offset),fn)
}

export function surge(map: remapper.V3Difficulty, stump = 0.4, duration = 0.75): Effect<remapper.Wall>
{
    const parametricEffect = function(surgeTime: number): Effect<remapper.Wall>
    {     
        return effects.parameterizeEffect(
            function(wall: remapper.Wall)
            {                
                const track = randomTrackName()
             
                const wallheight = wall.height
                const hjd = wall.halfJumpDuration
                const extra = 0.25
                const begin = hjd+surgeTime+extra
                const end = hjd+surgeTime+duration+extra
                const scale = [[1,stump/wallheight,1,0],[1,stump/wallheight,1,begin],[1,1,1,end]] as remapper.ComplexPointsVec3

                const animateTrack = effects.animateTrack(hjd+surgeTime+duration+extra,effects.animateScaleTrack(scale))

                return effects.trackAnimationEffect(map,animateTrack,track,-hjd-extra)
            }
        )        
    }

    return effects.parameterizeEffectByCustomData(customDataField("surge"),parametricEffect)
}

// Value should be the value for right hand notes.
export function symmetricNoteEffect(effect: NumberGroupEffect<remapper.ColorNote>, value: number): NoteEffect
{
    const leftEffect = effect(-value)
    const rightEffect = effect(value)

    return filterEffect(noteColorFilter(remapper.NoteColor.RED),leftEffect,rightEffect)
}

// Make sure animation exists
export function uninteractableAfterPlayer<T extends BSBasicObject>(delta=0.04): Effect<T>
{
    //return effects.animateUninteractable([[0,0],[0,1]])
    return function(t: BSBasicObject)
    {
        const anim = t.unsafeCustomData["animation"] as Record<string,unknown>
        anim["interactable"] = [[1,0],[1,0.5+delta],[0,0.5+delta+0.1]]
    }
}


// direction basically horizontally mirrors the spiral
export function wallSpiral(startTime: number, endTime: number, startAngle: number, period: number, direction: number, wallDist = 0.125, xradius = 2, yradius = 1.5, xoffset = 0, yoffset = 1.25): PointTimeSamples
{
    const pattern : TimePointPattern = function(time: number)
    {
        const moduloTime = time - startTime
        const angle = degreesToRadians(startAngle) + 2*Math.PI*moduloTime/period
        const x = xoffset + direction*xradius*Math.cos(angle)
        const y = yoffset + yradius*Math.sin(angle)

        return [x,y]
    }

    const sampler : TimeSampler = geometry.timeSampler(startTime, wallDist)

    return geometry.sampleTime(pattern,sampler,startTime,endTime)
}

export function wallSpiralPlace(startTime: number, endTime: number, startAngle: number, period: number, direction: number, wallDist = 0.125, xradius = 2, yradius = 1.5, xoffset = 0, yoffset = 1.25, wallside = 0.5, fake = false): CreatorV3<remapper.Wall>
{
    const samples = wallSpiral(startTime,endTime,startAngle,period,direction,wallDist,xradius,yradius,xoffset,yoffset)

    return geometry.placeWalls(samples, wallDist, wallside, fake)
}

// Set distortion effects to false with settings setter for this.
/*export function windowWall(red = 0.75, green = 0.2, blue = 0): Effect<remapper.Wall>
{
    return effects.setColor(red,green,blue,0)
}*/
// This assumes that the position and scale have been initialized
export function windowWall(borderThickness = 0.1): CreatorV3<remapper.Wall>
{
    return parameterizeCreationV3(function(wall: remapper.Wall): CreatorV3<remapper.Wall>
    {
        wall.coordinates = wall.coordinates ?? [0,0]
        wall.scale = wall.scale ?? [0,0,0]
        const startX = wall.coordinates[0]
        const startY = wall.coordinates[1]
        const endX = wall.coordinates[0] + wall.scale[0]
        const endY = wall.coordinates[1] + wall.scale[1]
        const depth = wall.scale[2]

        const broad = (endX - startX) > borderThickness*2
        const tall = (endY - startY) > borderThickness*2

        if(broad && tall)
        {
            // Split
            const fun = function(i: number): Effect<remapper.Wall>
            {
                let minX, width, minY, height : number

                if(i == 0)
                {
                    // Top
                    minX = startX
                    width = endX - startX
                    minY = endY - borderThickness
                    height = borderThickness
                }
                else if(i == 1)
                {
                    // Right
                    minX = endX - borderThickness
                    width = borderThickness
                    minY = startY
                    height = endY - startY
                }
                else if(i == 2)
                {
                    // Bottom
                    minX = startX
                    width = endX - startX
                    minY = startY
                    height = borderThickness
                }
                else if(i == 3)
                {
                    // Left
                    minX = startX
                    width = borderThickness
                    minY = startY
                    height = endY - startY
                }
                else
                {
                    console.log("Border wall with unknown index!: " + i)
                    return effects.noEffect()
                }

                const setpos = effects.setCoordinates([minX,minY])
                const setscale = effects.setScale([width,height,depth])

                return effects.combineEffects([setpos,setscale])
            }

            const copy = copyObjectV3(4,fun)
            const dissolve = effects.animateDissolve([[0,0],[0,1]])

            return createAndEffectV3(copy,dissolve)
        }
        else
        {
            // If it is narrow and/or short height, just leave it as is.
            return noCreationV3()
        }
    })
}

// slowTime is a proportion as in animations, so 0 means spawn time, 0.5 means the time the player has to hit the note.
export function zoomIn<T extends BSBasicObject>(spawnDist = 35, slowDist = 15, slowTime = 0.05): Effect<T>
{
    const playDist = 1

    const spawn = [0,0,spawnDist,0]
    const slowDown = [0,0,slowDist,slowTime]
    const play = [0,0,playDist,0.5]
    const after = [0,0,-slowDist,1.0]

    const definitePosition: remapper.ComplexPointsVec3 = [spawn,slowDown,play,after] as unknown as remapper.ComplexPointsVec3
    
    return effects.animateDefinitePosition(definitePosition)
}